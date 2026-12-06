import "server-only";
import { dbProvider } from "@/lib/db";
import type { ODataEntitySet, ODataField } from "./entities";
import { ODataError, parseFilter, type FilterNode, type Literal, type Operand } from "./filter-parser";

/** Largest page served in one response. Larger reads are paged with @odata.nextLink. */
export const MAX_PAGE_SIZE = 1000;

type Where = Record<string, unknown>;

export interface ODataQueryOptions {
  filter?: string | null;
  search?: string | null;
  orderby?: string | null;
  select?: string | null;
  top?: string | null;
  skip?: string | null;
}

export interface BuiltQuery {
  where: Where;
  orderBy: Record<string, unknown>[];
  select: Record<string, unknown>;
  take: number;
  skip: number;
  /** True when the client did not ask for $top (server-driven paging applies). */
  serverPaged: boolean;
  fields: string[];
}

const insensitive = dbProvider === "postgresql" ? { mode: "insensitive" } : {};

function field(set: ODataEntitySet, name: string): ODataField & { name: string; path: string[] } {
  // DTOs are flat, so only plain names are valid (no "a/b" navigation paths).
  const def = Object.hasOwn(set.fields, name) ? set.fields[name] : undefined;
  if (!def) throw new ODataError(`Unknown property '${name}'`);
  return { ...def, name, path: def.path ?? [name] };
}

/** Wraps a leaf condition in the nested Prisma path: ["client","name"] → { client: { name: cond } }. */
function nest(path: string[], leaf: unknown): Where {
  return path.reduceRight<unknown>((acc, key) => ({ [key]: acc }), leaf) as Where;
}

/** Condition on a field; to-many fields match when any related row matches. */
function cond(f: ODataField & { path: string[] }, leaf: unknown, negate = false): Where {
  if (f.many) return { [f.many.relation]: { [negate ? "none" : "some"]: nest(f.path, leaf) } };
  return negate ? { NOT: nest(f.path, leaf) } : nest(f.path, leaf);
}

function coerce(f: ODataField & { name: string }, v: Literal): Literal {
  if (v === null) return null;
  switch (f.type) {
    case "number":
      if (typeof v !== "number") throw new ODataError(`'${f.name}' expects a number`);
      return v;
    case "date":
      if (v instanceof Date) return v;
      if (typeof v === "string") {
        const d = new Date(v);
        if (!Number.isNaN(d.getTime())) return d;
      }
      throw new ODataError(`'${f.name}' expects a date`);
    case "boolean":
      if (typeof v !== "boolean") throw new ODataError(`'${f.name}' expects true or false`);
      return v;
    case "enum": {
      const s = String(v);
      // Case-insensitive match to the canonical enum value (grids lower-case filter values).
      const hit = f.values?.find((x) => x.toLowerCase() === s.toLowerCase());
      if (f.values && !hit) throw new ODataError(`'${s}' is not a valid value for '${f.name}'`);
      return hit ?? s;
    }
    default:
      return typeof v === "string" ? v : String(v);
  }
}

const FLIP = { eq: "eq", ne: "ne", gt: "lt", ge: "le", lt: "gt", le: "ge" } as const;
const PRISMA_OP = { eq: "equals", ne: "not", gt: "gt", ge: "gte", lt: "lt", le: "lte" } as const;

function toWhere(set: ODataEntitySet, node: FilterNode): Where {
  switch (node.kind) {
    case "and": return { AND: [toWhere(set, node.left), toWhere(set, node.right)] };
    case "or": return { OR: [toWhere(set, node.left), toWhere(set, node.right)] };
    case "not": return { NOT: toWhere(set, node.node) };
    case "func": {
      const [fOp, vOp] = [node.field, node.value];
      if (fOp.kind !== "field" || vOp.kind !== "literal") throw new ODataError(`${node.fn}() expects (property, 'text')`);
      const f = field(set, fOp.name);
      if (f.count) throw new ODataError(`'${f.name}' cannot be filtered`);
      if (f.type === "enum") {
        // Enums only support equals/in — resolve the text match against the known values.
        const term = String(vOp.value ?? "").toLowerCase();
        const test = (v: string) =>
          node.fn === "contains" ? v.includes(term) : node.fn === "startswith" ? v.startsWith(term) : v.endsWith(term);
        return cond(f, { in: (f.values ?? []).filter((v) => test(v.toLowerCase())) });
      }
      if (f.type !== "string") throw new ODataError(`${node.fn}() requires a text property`);
      const key = node.fn === "contains" ? "contains" : node.fn === "startswith" ? "startsWith" : "endsWith";
      return cond(f, { [key]: String(vOp.value ?? ""), ...(fOp.ignoreCase ? insensitive : {}) });
    }
    case "compare": {
      let { left, right, op } = node;
      if (left.kind === "literal" && right.kind === "field") {
        [left, right] = [right, left] as [Operand, Operand];
        op = FLIP[op];
      }
      if (left.kind !== "field" || right.kind !== "literal") throw new ODataError("Comparisons must be between a property and a value");
      const f = field(set, left.name);
      if (f.count) throw new ODataError(`'${f.name}' cannot be filtered`);
      const value = coerce(f, right.value);

      if (value === null) {
        if (op !== "eq" && op !== "ne") throw new ODataError("null can only be compared with eq / ne");
        // To-many: eq null = no related rows. Relation path (e.g. client.name): no related row or column is null.
        if (f.many) return { [f.many.relation]: op === "eq" ? { none: {} } : { some: {} } };
        return op === "eq" ? nest(f.path, null) : { NOT: nest(f.path, null) };
      }
      if (f.type === "enum" && op !== "eq" && op !== "ne") throw new ODataError(`'${f.name}' supports only eq / ne`);
      const ci = left.ignoreCase && f.type === "string" ? insensitive : {};
      // To-many ne: none of the related rows has the value.
      if (op === "ne") return f.many ? cond(f, { equals: value, ...ci }, true) : nest(f.path, { not: value, ...ci });
      return cond(f, { [PRISMA_OP[op]]: value, ...ci });
    }
  }
}

function buildSearch(set: ODataEntitySet, search: string): Where | null {
  // OData v4 $search: the raw keyword(s); several searches may be joined with " OR ".
  const terms = search.split(/\s+OR\s+/).map((t) => t.replace(/^"|"$/g, "").trim()).filter(Boolean);
  const fields = Object.keys(set.fields).filter((k) => set.fields[k].searchable);
  if (!terms.length || !fields.length) return null;
  return {
    OR: terms.flatMap((term) =>
      fields.map((name) => cond(field(set, name), { contains: term, ...insensitive })),
    ),
  };
}

function buildOrderBy(set: ODataEntitySet, orderby: string): Record<string, unknown>[] {
  return orderby
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((part) => {
      const [name, dir = "asc"] = part.split(/\s+/);
      const f = field(set, name);
      if (f.many) throw new ODataError(`'${name}' cannot be sorted`);
      if (f.count) {
        // _count.tasks → { tasks: { _count: dir } }
        return { [f.path[1]]: { _count: dir.toLowerCase() === "desc" ? "desc" : "asc" } };
      }
      return nest(f.path, dir.toLowerCase() === "desc" ? "desc" : "asc");
    });
}

/** Builds a Prisma `select` that fetches exactly the DTO fields. */
function buildSelect(set: ODataEntitySet, names: string[]): Record<string, unknown> {
  const select: Record<string, unknown> = {};
  for (const name of names) {
    const f = field(set, name);
    let node = select;
    if (f.many) {
      // { clients: { select: {...}, orderBy } } — fields on the same relation share one select.
      const rel = f.many.relation;
      const existing = node[rel] as { select: Record<string, unknown> } | undefined;
      const child = existing?.select ?? {};
      node[rel] = { select: child, ...(f.many.orderBy ? { orderBy: f.many.orderBy } : {}) };
      node = child;
    }
    const path = f.path;
    path.forEach((key, i) => {
      if (i === path.length - 1) {
        node[key] = true;
      } else {
        const existing = node[key] as { select: Record<string, unknown> } | undefined;
        const child = existing?.select ?? {};
        node[key] = { select: child };
        node = child;
      }
    });
  }
  return select;
}

function int(v: string | null | undefined, name: string): number | undefined {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new ODataError(`${name} must be a non-negative integer`);
  return n;
}

export function buildQuery(set: ODataEntitySet, companyId: string, o: ODataQueryOptions): BuiltQuery {
  const fields = o.select
    ? o.select.split(",").map((s) => s.trim()).filter(Boolean)
    : Object.keys(set.fields);
  fields.forEach((f) => field(set, f)); // validate

  const and: Where[] = [{ companyId }]; // tenant scope — always first, never optional
  if (o.filter) and.push(toWhere(set, parseFilter(o.filter)));
  if (o.search) {
    const s = buildSearch(set, o.search);
    if (s) and.push(s);
  }

  const top = int(o.top, "$top");
  const skip = int(o.skip, "$skip") ?? 0;
  const orderBy = buildOrderBy(set, o.orderby || set.defaultOrderBy);
  // Stable paging: always end with the primary key.
  if (!orderBy.some((x) => "id" in x)) orderBy.push({ id: "asc" });

  return {
    where: { AND: and },
    orderBy,
    select: buildSelect(set, fields),
    take: Math.min(top ?? MAX_PAGE_SIZE, MAX_PAGE_SIZE),
    skip,
    serverPaged: top === undefined,
    fields,
  };
}

/** Flattens a Prisma row into the DTO shape; Decimal → number, Date → ISO string. */
export function toDto(set: ODataEntitySet, row: Record<string, unknown>, fields: string[]) {
  const out: Record<string, unknown> = {};
  for (const name of fields) {
    const f = field(set, name);
    const read = (start: unknown) => f.path.reduce<unknown>((v, key) => (v == null ? null : (v as Record<string, unknown>)[key]), start);
    if (f.many) {
      const related = (row[f.many.relation] as unknown[] | undefined) ?? [];
      out[name] = related.map(read).filter((v) => v != null).join(", ");
      continue;
    }
    let v = read(row);
    if (v instanceof Date) v = v.toISOString();
    else if (v != null && typeof v === "object" && "toNumber" in v) v = (v as { toNumber(): number }).toNumber();
    out[name] = v ?? null;
  }
  return out;
}
