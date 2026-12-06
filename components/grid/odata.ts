/**
 * Client-side OData v4 query building for ArGrid.
 * Produces the syntax understood by lib/odata (the server parser).
 */

export type ColumnType = "string" | "number" | "date" | "boolean" | "enum";

export type FilterOperator =
  | "contains" | "startswith" | "endswith"
  | "eq" | "ne" | "gt" | "ge" | "lt" | "le"
  | "isnull" | "isnotnull";

export interface ColumnFilter {
  field: string;
  type: ColumnType;
  operator: FilterOperator;
  /** string for text/enum/date ("YYYY-MM-DD"), number, boolean; ignored for isnull / isnotnull. */
  value: string | number | boolean | null;
}

export interface SortDescriptor {
  field: string;
  direction: "asc" | "desc";
}

export interface ODataQueryState {
  page: number; // 1-based
  pageSize: number;
  sort: SortDescriptor[];
  filters: ColumnFilter[];
  search: string;
}

export interface ODataPage<Row> {
  rows: Row[];
  count: number;
}

export const OPERATORS: Record<ColumnType, { value: FilterOperator; label: string }[]> = {
  string: [
    { value: "contains", label: "Contains" },
    { value: "startswith", label: "Starts with" },
    { value: "endswith", label: "Ends with" },
    { value: "eq", label: "Equals" },
    { value: "ne", label: "Not equal" },
    { value: "isnull", label: "Is empty" },
    { value: "isnotnull", label: "Is not empty" },
  ],
  number: [
    { value: "eq", label: "=" },
    { value: "ne", label: "≠" },
    { value: "gt", label: ">" },
    { value: "ge", label: "≥" },
    { value: "lt", label: "<" },
    { value: "le", label: "≤" },
    { value: "isnull", label: "Is empty" },
    { value: "isnotnull", label: "Is not empty" },
  ],
  date: [
    { value: "eq", label: "On" },
    { value: "ne", label: "Not on" },
    { value: "gt", label: "After" },
    { value: "ge", label: "On or after" },
    { value: "lt", label: "Before" },
    { value: "le", label: "On or before" },
    { value: "isnull", label: "Is empty" },
    { value: "isnotnull", label: "Is not empty" },
  ],
  boolean: [{ value: "eq", label: "Is" }],
  enum: [
    { value: "eq", label: "Is" },
    { value: "ne", label: "Is not" },
  ],
};

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Local calendar day [start, next) as ISO instants. */
function dayRange(ymd: string): [string, string] {
  const [y, m, d] = ymd.split("-").map(Number);
  const start = new Date(y, m - 1, d);
  const next = new Date(y, m - 1, d + 1);
  return [start.toISOString(), next.toISOString()];
}

export function filterToOData(f: ColumnFilter): string | null {
  const { field, operator: op } = f;
  if (op === "isnull") return `${field} eq null`;
  if (op === "isnotnull") return `${field} ne null`;
  if (f.value === null || f.value === "") return null;

  switch (f.type) {
    case "string": {
      const v = quote(String(f.value).toLowerCase());
      if (op === "contains" || op === "startswith" || op === "endswith") return `${op}(tolower(${field}),${v})`;
      return `tolower(${field}) ${op} ${v}`;
    }
    case "enum":
      return `${field} ${op} ${quote(String(f.value))}`;
    case "boolean":
      return `${field} eq ${f.value === true || f.value === "true"}`;
    case "number": {
      const n = Number(f.value);
      return Number.isFinite(n) ? `${field} ${op} ${n}` : null;
    }
    case "date": {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(f.value))) return null;
      // A date filter means the whole local day, whatever time the stored value has.
      const [start, next] = dayRange(String(f.value));
      switch (op) {
        case "eq": return `${field} ge ${start} and ${field} lt ${next}`;
        case "ne": return `(${field} lt ${start} or ${field} ge ${next})`;
        case "gt": return `${field} ge ${next}`;
        case "ge": return `${field} ge ${start}`;
        case "lt": return `${field} lt ${start}`;
        case "le": return `${field} lt ${next}`;
        default: return null;
      }
    }
  }
}

export function buildParams(
  q: Pick<ODataQueryState, "sort" | "filters" | "search">,
  page?: { top: number; skip: number },
  count = true,
): URLSearchParams {
  const p = new URLSearchParams();
  const filter = q.filters
    .map(filterToOData)
    .filter((x): x is string => Boolean(x))
    .map((x) => `(${x})`)
    .join(" and ");
  if (filter) p.set("$filter", filter);
  if (q.search.trim()) p.set("$search", q.search.trim());
  if (q.sort.length) p.set("$orderby", q.sort.map((s) => (s.direction === "desc" ? `${s.field} desc` : s.field)).join(","));
  if (page) {
    p.set("$top", String(page.top));
    p.set("$skip", String(page.skip));
  }
  if (count) p.set("$count", "true");
  return p;
}

export async function fetchOData<Row>(url: string, params: URLSearchParams, signal?: AbortSignal): Promise<ODataPage<Row>> {
  const res = await fetch(`${url}?${params}`, { headers: { Accept: "application/json" }, signal });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? `${res.status} ${res.statusText}`);
  return { rows: body.value ?? [], count: body["@odata.count"] ?? body.value?.length ?? 0 };
}

/** Reads every row matching the current filter/search/sort, page by page (for export). */
export async function fetchAll<Row>(
  url: string,
  q: Pick<ODataQueryState, "sort" | "filters" | "search">,
  max = 50_000,
  chunk = 1000,
): Promise<Row[]> {
  const out: Row[] = [];
  for (let skip = 0; skip < max; skip += chunk) {
    const { rows } = await fetchOData<Row>(url, buildParams(q, { top: chunk, skip }, false));
    out.push(...rows);
    if (rows.length < chunk) break;
  }
  return out.slice(0, max);
}
