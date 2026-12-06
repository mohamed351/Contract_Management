import "server-only";
import { unstable_rethrow } from "next/navigation";
import { db } from "@/lib/db";
import { getTenantContext, hasPermission, UnauthorizedError } from "@/lib/tenant";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function errorResponse(err: unknown) {
  unstable_rethrow(err);
  if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
  if (err instanceof UnauthorizedError) return Response.json({ error: err.message }, { status: 401 });
  console.error("[reports]", err);
  return Response.json({ error: "Internal server error" }, { status: 500 });
}

export async function requireReportsContext(permission: "reports.read" | "reports.design") {
  const ctx = await getTenantContext();
  if (!hasPermission(ctx, permission)) throw new HttpError(403, "Forbidden");
  return ctx;
}

const MAX_DEFINITION_BYTES = 2_000_000;

/** Validates a report body coming from the designer. */
export function parseReportInput(body: unknown) {
  if (!body || typeof body !== "object") throw new HttpError(400, "Expected a JSON object");
  const b = body as Record<string, unknown>;
  const definition = b.definition;
  if (!definition || typeof definition !== "object" || !Array.isArray((definition as { bands?: unknown }).bands)) {
    throw new HttpError(400, "definition must be a report object with a bands array");
  }
  const serialized = JSON.stringify(definition);
  if (serialized.length > MAX_DEFINITION_BYTES) throw new HttpError(413, "Report definition is too large");

  const name =
    (typeof b.name === "string" && b.name.trim()) ||
    (typeof (definition as { name?: unknown }).name === "string" && ((definition as { name: string }).name.trim())) ||
    "";
  if (!name) throw new HttpError(400, "name is required");

  return {
    name: name.slice(0, 200),
    description: typeof b.description === "string" ? b.description.slice(0, 1000) : null,
    entitySet: typeof b.entitySet === "string" ? b.entitySet.slice(0, 100) : null,
    definition: serialized,
  };
}

export const reportSummarySelect = {
  id: true,
  name: true,
  description: true,
  entitySet: true,
  updatedAt: true,
} as const;

export { db };
