import type { NextRequest } from "next/server";
import { handleDelete, handleRead, handleUpdate } from "@/lib/crud/handler";

type Ctx = RouteContext<"/api/odata/[entity]/[id]">;

/** One record in its editable shape (form values). */
export async function GET(_request: NextRequest, ctx: Ctx) {
  const { entity, id } = await ctx.params;
  return handleRead(entity, id);
}

/** Partial update — only the fields sent are changed. */
export async function PATCH(request: NextRequest, ctx: Ctx) {
  const { entity, id } = await ctx.params;
  return handleUpdate(request, entity, id);
}

export async function DELETE(_request: NextRequest, ctx: Ctx) {
  const { entity, id } = await ctx.params;
  return handleDelete(entity, id);
}
