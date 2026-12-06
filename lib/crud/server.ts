import "server-only";
import { passwordProblem } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { getEntitySet } from "@/lib/odata/entities";
import type { TenantContext } from "@/lib/tenant";
import { currencyHooks } from "./custom/currencies";
import { clientUserStore } from "./custom/client-users";
import { memberStore } from "./custom/members";
import { roleStore } from "./custom/roles";
import { nextTicketNumber, ticketHooks } from "./custom/tickets";
import { CrudError, isUniqueViolation, ValidationError } from "./errors";
import { getFormDef, type FieldDef, type FormDef } from "./forms";
import type { CustomStore, Data, DbClient, ModelHooks } from "./types";

export { CrudError, ValidationError } from "./errors";

interface JoinDelegate {
  deleteMany(args: unknown): Promise<unknown>;
  createMany(args: unknown): Promise<unknown>;
}

/** How a "lookupMany" form field is stored: rows of a join model. */
interface ManyRelation {
  /** Relation on the owning model, e.g. Project.clients */
  relation: string;
  /** Join-row column pointing at the owner (projectId) and at the chosen row (clientId). */
  ownerKey: string;
  targetKey: string;
  join: (c?: DbClient) => JoinDelegate;
}

interface WriteDelegate {
  findFirst(args: unknown): Promise<Data | null>;
  create(args: unknown): Promise<Data>;
  updateMany(args: unknown): Promise<{ count: number }>;
  deleteMany(args: unknown): Promise<{ count: number }>;
}

interface Model {
  /** Name used in the audit log. */
  auditName: string;
  /** Table-backed sets: the Prisma model. */
  delegate?: (c?: DbClient) => WriteDelegate;
  many?: Record<string, ManyRelation>;
  hooks?: ModelHooks;
  /** Sets spanning several tables. */
  store?: CustomStore;
  /** Auto-numbered rows: `number` is assigned on create (retried on a race). */
  nextNumber?: (companyId: string) => Promise<string>;
}

const w = (x: unknown) => x as WriteDelegate;

/** Persistence per editable entity set. */
const models: Record<string, Model> = {
  Projects: {
    delegate: (c = db) => w(c.project),
    auditName: "Project",
    many: {
      clientIds: { relation: "clients", ownerKey: "projectId", targetKey: "clientId", join: (c = db) => c.projectClient as unknown as JoinDelegate },
    },
  },
  Tasks: { delegate: (c = db) => w(c.task), auditName: "Task" },
  Requirements: { delegate: (c = db) => w(c.requirement), auditName: "Requirement" },
  Contracts: { delegate: (c = db) => w(c.contract), auditName: "Contract" },
  CostRequests: { delegate: (c = db) => w(c.costRequest), auditName: "CostRequest", nextNumber: (id) => nextCostRequestNumber(id) },
  Clients: { delegate: (c = db) => w(c.client), auditName: "Client" },
  Currencies: { delegate: (c = db) => w(c.currency), auditName: "Currency", hooks: currencyHooks },
  Tickets: { delegate: (c = db) => w(c.supportTicket), auditName: "Ticket", hooks: ticketHooks, nextNumber: nextTicketNumber },
  ClientUsers: { auditName: "ClientUser", store: clientUserStore },
  Members: { auditName: "Member", store: memberStore },
  Roles: { auditName: "Role", store: roleStore },
};

export function resolveEditable(entitySet: string) {
  const form = getFormDef(entitySet);
  const model = form && models[form.entitySet];
  if (!form || !model) throw new CrudError(405, `'${entitySet}' cannot be edited`);
  return { form, model };
}

// ───────────────────────────── validation ─────────────────────────────

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const ID = (x: unknown) => typeof x === "string" && x.length > 0 && x.length <= 64;

function coerce(f: FieldDef, raw: unknown): unknown {
  const empty =
    raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "") || (Array.isArray(raw) && raw.length === 0);
  if (empty) {
    if (f.required) throw f.label + " is required";
    return f.kind === "boolean" ? false : f.kind === "lookupMany" || f.kind === "checklist" ? [] : null;
  }
  switch (f.kind) {
    case "text":
    case "textarea":
    case "email": {
      if (typeof raw !== "string") throw `${f.label} must be text`;
      let v = raw.trim();
      if (f.case === "upper") v = v.toUpperCase();
      if (f.case === "lower") v = v.toLowerCase();
      if (f.maxLength && v.length > f.maxLength) throw `${f.label} must be at most ${f.maxLength} characters`;
      if (f.kind === "email" && !EMAIL.test(v)) throw `${f.label} must be a valid email address`;
      if (f.pattern && !f.pattern.test(v)) throw f.patternMessage ?? `${f.label} has an invalid format`;
      return v;
    }
    case "password": {
      if (typeof raw !== "string") throw `${f.label} must be text`;
      const problem = passwordProblem(raw);
      if (problem) throw problem;
      return raw;
    }
    case "integer":
    case "decimal": {
      const n = typeof raw === "number" ? raw : Number(raw);
      if (!Number.isFinite(n)) throw `${f.label} must be a number`;
      if (f.kind === "integer" && !Number.isInteger(n)) throw `${f.label} must be a whole number`;
      if (f.min !== undefined && n < f.min) throw `${f.label} must be at least ${f.min}`;
      if (f.max !== undefined && n > f.max) throw `${f.label} must be at most ${f.max}`;
      return n;
    }
    case "date": {
      if (typeof raw !== "string" || !YMD.test(raw)) throw `${f.label} must be a date (YYYY-MM-DD)`;
      const d = new Date(`${raw}T00:00:00.000Z`);
      if (Number.isNaN(d.getTime())) throw `${f.label} is not a valid date`;
      return d;
    }
    case "boolean":
      if (typeof raw === "boolean") return raw;
      if (raw === "true" || raw === "false") return raw === "true";
      throw `${f.label} must be true or false`;
    case "enum":
      if (typeof raw !== "string" || !f.options?.includes(raw)) throw `${f.label} has an invalid value`;
      return raw;
    case "checklist": {
      if (!Array.isArray(raw) || raw.some((x) => typeof x !== "string" || !f.options?.includes(x))) throw `${f.label} has an invalid value`;
      return [...new Set(raw as string[])];
    }
    case "lookup":
      if (!ID(raw)) throw `${f.label} is invalid`;
      return raw;
    case "lookupMany": {
      if (!Array.isArray(raw) || !raw.every(ID)) throw `${f.label} is invalid`;
      const ids = [...new Set(raw as string[])];
      if (f.maxLength && ids.length > f.maxLength) throw `${f.label}: at most ${f.maxLength}`;
      return ids;
    }
  }
}

const lookupWhere = (f: FieldDef) => Object.fromEntries((f.lookup!.where ?? []).map((c) => [c.member, c.value]));

/**
 * Validates a request body against the form definition.
 * create: every field is validated (missing → default / null).
 * update: only the fields present are validated (PATCH semantics); password empty = keep.
 */
async function validate(form: FormDef, body: unknown, ctx: TenantContext, existing: Data | null): Promise<Data> {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new CrudError(400, "Expected a JSON object");
  const mode = existing ? "update" : "create";
  const input = body as Data;
  const known = new Set(form.fields.map((f) => f.name));
  const unknown = Object.keys(input).filter((k) => !known.has(k));
  if (unknown.length) throw new CrudError(400, `Unknown or read-only field(s): ${unknown.join(", ")}`);

  const data: Data = {};
  const errors: Record<string, string> = {};
  for (const f of form.fields) {
    if (mode === "update" && f.createOnly) continue;
    if (mode === "update" && !(f.name in input)) continue;
    const raw = f.name in input ? input[f.name] : f.defaultValue;
    if (f.kind === "password" && (raw == null || raw === "")) continue; // nothing to set / keep current
    try {
      data[f.name] = coerce(f, raw);
    } catch (msg) {
      errors[f.name] = String(msg);
    }
  }

  // Foreign keys must point at records of the same tenant (and meet the lookup's fixed conditions).
  await Promise.all(
    form.fields
      .filter((f) => (f.kind === "lookup" || f.kind === "lookupMany") && !errors[f.name] && data[f.name] != null)
      .map(async (f) => {
        const set = getEntitySet(f.lookup!.entitySet)!;
        const member = f.lookup!.valueMember ?? "id";
        if (f.kind === "lookupMany") {
          const ids = data[f.name] as string[];
          if (!ids.length) return;
          const n = await set.delegate().count({ where: { id: { in: ids }, companyId: ctx.companyId, ...lookupWhere(f) } });
          if (n !== ids.length) errors[f.name] = `One or more ${f.label.toLowerCase()} were not found`;
          return;
        }
        // Unchanged values stay valid even if the target was deactivated since.
        if (existing && existing[f.name] === data[f.name]) return;
        const n = await set.delegate().count({ where: { [member]: data[f.name], companyId: ctx.companyId, ...lookupWhere(f) } });
        if (n === 0) errors[f.name] = `${f.label} not found`;
      }),
  );

  if (Object.keys(errors).length) throw new ValidationError(errors);
  return data;
}

// ───────────────────────────── entity rules ─────────────────────────────

/** Rules applied after validation. `existing` is null on create. */
async function applyRules(form: FormDef, model: Model, data: Data, existing: Data | null, ctx: TenantContext) {
  const entitySet = form.entitySet;
  const merged = { ...existing, ...data };

  // Cascading lookups: the chosen row must belong to the selected parent (e.g. requirement ↔ project).
  for (const f of form.fields) {
    const dep = f.lookup?.dependsOn;
    if (!dep || !merged[f.name]) continue;
    if (!(f.name in data) && !(dep.field in data)) continue;
    const set = getEntitySet(f.lookup!.entitySet)!;
    // The member may be a to-many OData field (e.g. a project's clientIds): any related row matches.
    const m = set.fields[dep.member];
    const parentValue = merged[dep.field] ?? null;
    const cond = m?.many
      ? parentValue == null
        ? { [m.many.relation]: { none: {} } }
        : { [m.many.relation]: { some: { [m.path![0]]: parentValue } } }
      : { [m?.path?.[0] ?? dep.member]: parentValue };
    const ok = await set.delegate().count({ where: { id: merged[f.name], companyId: ctx.companyId, ...cond } });
    if (!ok) {
      const parent = form.fields.find((x) => x.name === dep.field)?.label.toLowerCase() ?? dep.field;
      throw new ValidationError({ [f.name]: `Must belong to the selected ${parent}` });
    }
  }

  if (entitySet === "Tasks" && "status" in data) {
    // completedAt follows the status.
    if (data.status === "Completed" && existing?.status !== "Completed") data.completedAt = new Date();
    if (data.status !== "Completed") data.completedAt = null;
  }

  if (entitySet === "CostRequests") {
    if (!existing) data.initiatedBy = "Company";
  }

  // Money in the company's default currency unless another is chosen.
  if ((entitySet === "Contracts" || entitySet === "CostRequests") && (!existing || "currency" in data) && !data.currency) {
    const company = await db.company.findUniqueOrThrow({ where: { id: ctx.companyId }, select: { defaultCurrency: true } });
    data.currency = company.defaultCurrency;
  }

  const dateOrder: [string, string][] = [["startDate", "endDate"], ["startDate", "dueDate"]];
  for (const [a, b] of dateOrder) {
    const from = merged[a], to = merged[b];
    if (from instanceof Date && to instanceof Date && to < from) {
      throw new ValidationError({ [b]: "Must be on or after the start date" });
    }
  }

  await model.hooks?.beforeWrite?.(ctx, data, existing);
}

/** Next CR-#### number for the tenant. */
async function nextCostRequestNumber(companyId: string) {
  const last = await db.costRequest.findFirst({
    where: { companyId, number: { startsWith: "CR-" } },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  const n = last ? parseInt(last.number.slice(3), 10) || 0 : 0;
  return `CR-${String(n + 1).padStart(4, "0")}`;
}

// ───────────────────────────── serialization ─────────────────────────────

function selectFor(form: FormDef, model: Model) {
  return Object.fromEntries([
    ["id", true],
    ["updatedAt", true],
    ...form.fields
      .filter((f) => f.kind !== "password")
      .map((f) => {
        const rel = model.many?.[f.name];
        return rel ? [rel.relation, { select: { [rel.targetKey]: true } }] : [f.name, true];
      }),
  ]);
}

/** Join rows → id arrays, so a row reads like the form values: { clients: [{clientId}] } → { clientIds: [...] }. */
function withManyIds(model: Model, row: Data): Data {
  const out = { ...row };
  for (const [name, rel] of Object.entries(model.many ?? {})) {
    out[name] = ((row[rel.relation] as Data[] | undefined) ?? []).map((r) => r[rel.targetKey]);
    delete out[rel.relation];
  }
  return out;
}

/** Splits validated data into plain columns and lookupMany id lists. */
function splitMany(model: Model, data: Data) {
  const scalar: Data = {};
  const many: [ManyRelation, string[]][] = [];
  for (const [k, v] of Object.entries(data)) {
    const rel = model.many?.[k];
    if (rel) many.push([rel, v as string[]]);
    else scalar[k] = v;
  }
  return { scalar, many };
}

/** Record → form values (dates as YYYY-MM-DD, decimals as numbers, secrets never). */
function toFormValues(form: FormDef, row: Data) {
  const out: Data = { id: row.id, updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : (row.updatedAt ?? null) };
  for (const f of form.fields) {
    let v = f.kind === "password" ? null : row[f.name];
    if (Array.isArray(v)) v = [...v];
    else if (v instanceof Date) v = v.toISOString().slice(0, 10);
    else if (v != null && typeof v === "object" && "toNumber" in v) v = (v as { toNumber(): number }).toNumber();
    out[f.name] = v ?? null;
  }
  return out;
}

/** Audit payload without secrets. */
function forAudit(form: FormDef, data: Data) {
  const out = { ...data };
  for (const f of form.fields) if (f.kind === "password" && f.name in out) out[f.name] = "(changed)";
  return out;
}

async function audit(ctx: TenantContext, entity: string, action: string, entityId: string, data?: Data) {
  await db.auditLog.create({
    data: {
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: `${entity.toLowerCase()}.${action}`,
      entityType: entity,
      entityId,
      data: data ? (JSON.parse(JSON.stringify(data)) as object) : undefined,
    },
  });
}

const conflict = (form: FormDef) => new CrudError(409, `A ${form.title.toLowerCase()} with the same code or number already exists`);

// ───────────────────────────── operations ─────────────────────────────

async function readRaw(ctx: TenantContext, form: FormDef, model: Model, id: string): Promise<Data | null> {
  if (model.store) return model.store.read(ctx, id);
  const row = await model.delegate!().findFirst({ where: { id, companyId: ctx.companyId }, select: selectFor(form, model) });
  return row && withManyIds(model, row);
}

export async function readOne(ctx: TenantContext, entitySet: string, id: string) {
  const { form, model } = resolveEditable(entitySet);
  const row = await readRaw(ctx, form, model, id);
  if (!row) throw new CrudError(404, `${form.title} not found`);
  return toFormValues(form, row);
}

export async function createOne(ctx: TenantContext, entitySet: string, body: unknown) {
  const { form, model } = resolveEditable(entitySet);
  const data = await validate(form, body, ctx, null);
  await applyRules(form, model, data, null, ctx);

  if (model.store) {
    const id = await model.store.create(ctx, data);
    await audit(ctx, model.auditName, "created", id, forAudit(form, data));
    return readOne(ctx, entitySet, id);
  }

  for (let attempt = 0; ; attempt++) {
    if (model.nextNumber) data.number = await model.nextNumber(ctx.companyId);
    try {
      const { scalar, many } = splitMany(model, data);
      const id = await db.$transaction(async (tx) => {
        const created = await model.delegate!(tx).create({
          data: {
            ...scalar,
            ...Object.fromEntries(many.map(([rel, ids]) => [rel.relation, { create: ids.map((x) => ({ [rel.targetKey]: x })) }])),
            companyId: ctx.companyId,
            ...(form.entitySet === "CostRequests" ? { history: { create: { toStatus: data.status, changedById: ctx.userId } } } : {}),
          },
          select: { id: true },
        });
        await model.hooks?.afterWrite?.(tx, ctx, created.id as string, data, null);
        return created.id as string;
      });
      await audit(ctx, model.auditName, "created", id, forAudit(form, data));
      return readOne(ctx, entitySet, id);
    } catch (e) {
      // Auto-numbered rows can race; retry with the next number.
      if (isUniqueViolation(e) && model.nextNumber && attempt < 3) continue;
      if (isUniqueViolation(e)) throw conflict(form);
      throw e;
    }
  }
}

export async function updateOne(ctx: TenantContext, entitySet: string, id: string, body: unknown) {
  const { form, model } = resolveEditable(entitySet);
  const existing = await readRaw(ctx, form, model, id);
  if (!existing) throw new CrudError(404, `${form.title} not found`);

  const data = await validate(form, body, ctx, existing);
  await applyRules(form, model, data, existing, ctx);

  if (model.store) {
    await model.store.update(ctx, id, data, existing);
  } else {
    try {
      const { scalar, many } = splitMany(model, data);
      await db.$transaction(async (tx) => {
        // Tenant condition repeated in the write itself.
        // Only links changed (or nothing): still touch the row — updateMany with no columns reports 0 rows.
        const columns = Object.keys(scalar).length ? scalar : { updatedAt: new Date() };
        const { count } = await model.delegate!(tx).updateMany({ where: { id, companyId: ctx.companyId }, data: columns });
        if (count === 0) throw new CrudError(404, `${form.title} not found`);
        // lookupMany: replace the link rows with the submitted set.
        for (const [rel, ids] of many) {
          await rel.join(tx).deleteMany({ where: { [rel.ownerKey]: id } });
          if (ids.length) await rel.join(tx).createMany({ data: ids.map((x) => ({ [rel.ownerKey]: id, [rel.targetKey]: x })) });
        }
        await model.hooks?.afterWrite?.(tx, ctx, id, data, existing);
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict(form);
      throw e;
    }
  }

  if (form.entitySet === "CostRequests" && "status" in data && data.status !== existing.status) {
    await db.costRequestHistory.create({
      data: { costRequestId: id, fromStatus: existing.status as never, toStatus: data.status as never, changedById: ctx.userId },
    });
  }

  const changes = Object.fromEntries(
    Object.entries(data).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(normalize(existing[k]))),
  );
  await audit(ctx, model.auditName, "updated", id, forAudit(form, changes));
  return readOne(ctx, entitySet, id);
}

/** Decimal → number so unchanged values compare equal. */
const normalize = (v: unknown) => (v != null && typeof v === "object" && "toNumber" in v ? (v as { toNumber(): number }).toNumber() : v);

export async function deleteOne(ctx: TenantContext, entitySet: string, id: string) {
  const { form, model } = resolveEditable(entitySet);
  if (model.store) {
    await model.store.remove(ctx, id);
  } else {
    await model.hooks?.beforeDelete?.(ctx, id);
    const { count } = await model.delegate!().deleteMany({ where: { id, companyId: ctx.companyId } });
    if (count === 0) throw new CrudError(404, `${form.title} not found`);
  }
  await audit(ctx, model.auditName, "deleted", id);
}
