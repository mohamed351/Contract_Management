import type { NextRequest } from "next/server";
import { handleCreate } from "@/lib/crud/handler";
import { queryEntitySet } from "@/lib/odata/handler";

type Ctx = RouteContext<"/api/odata/[entity]">;

/** Query the entity set ($filter, $orderby, $top, $skip, $count, $select, $search). */
export async function GET(request: NextRequest, ctx: Ctx) {
  const { entity } = await ctx.params;
  return queryEntitySet(request, entity);
}

/** Create a record. Body: the fields of lib/crud/forms.ts. */
export async function POST(request: NextRequest, ctx: Ctx) {
  const { entity } = await ctx.params;
  return handleCreate(request, entity);
}
