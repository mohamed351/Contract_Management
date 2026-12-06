import "server-only";
import { unstable_rethrow } from "next/navigation";
import { PortalAccessError } from "@/lib/portal";
import { getTenantContext, hasPermission, UnauthorizedError } from "@/lib/tenant";
import { getFormDef } from "./forms";
import { createOne, CrudError, deleteOne, readOne, updateOne, ValidationError } from "./server";
import type { TenantContext } from "@/lib/tenant";

const HEADERS = { "Cache-Control": "no-store" };

export function errorResponse(err: unknown) {
  unstable_rethrow(err);
  if (err instanceof ValidationError) {
    return Response.json({ error: { code: "400", message: err.message, details: err.details } }, { status: 400, headers: HEADERS });
  }
  const status =
    err instanceof CrudError ? err.status : err instanceof PortalAccessError ? (err.staff ? 403 : 401) : err instanceof UnauthorizedError ? 401 : 500;
  if (status === 500) console.error("[crud]", err);
  const message = status === 500 ? "Internal server error" : (err as Error).message;
  return Response.json({ error: { code: String(status), message } }, { status, headers: HEADERS });
}

async function context(entitySet: string, write: boolean): Promise<TenantContext> {
  const ctx = await getTenantContext();
  const form = getFormDef(entitySet);
  if (!form) throw new CrudError(405, `'${entitySet}' cannot be edited`);
  // Reading a single record for editing needs the same permission as writing it.
  if (!hasPermission(ctx, form.permission)) throw new CrudError(403, write ? "You are not allowed to change this record" : "Forbidden");
  return ctx;
}

async function readBody(request: Request) {
  try {
    return await request.json();
  } catch {
    throw new CrudError(400, "Request body must be JSON");
  }
}

export async function handleCreate(request: Request, entitySet: string) {
  try {
    const ctx = await context(entitySet, true);
    const created = await createOne(ctx, entitySet, await readBody(request));
    return Response.json(created, { status: 201, headers: HEADERS });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function handleRead(entitySet: string, id: string) {
  try {
    const ctx = await context(entitySet, false);
    return Response.json(await readOne(ctx, entitySet, id), { headers: HEADERS });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function handleUpdate(request: Request, entitySet: string, id: string) {
  try {
    const ctx = await context(entitySet, true);
    return Response.json(await updateOne(ctx, entitySet, id, await readBody(request)), { headers: HEADERS });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function handleDelete(entitySet: string, id: string) {
  try {
    const ctx = await context(entitySet, true);
    await deleteOne(ctx, entitySet, id);
    return new Response(null, { status: 204, headers: HEADERS });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Rejects cross-site POSTs (the session cookie would otherwise ride along). */
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) throw new CrudError(403, "Invalid origin");
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body = await readBody(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new CrudError(400, "Expected a JSON object");
  return body as Record<string, unknown>;
}

export const NO_STORE = HEADERS;
