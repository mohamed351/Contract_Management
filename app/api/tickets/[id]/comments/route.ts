import { assertSameOrigin, errorResponse, NO_STORE, readJson } from "@/lib/crud/handler";
import { CrudError } from "@/lib/crud/errors";
import { getTenantContext, hasPermission } from "@/lib/tenant";
import { addStaffComment, listComments } from "@/lib/tickets";

type Ctx = RouteContext<"/api/tickets/[id]/comments">;

/** Staff: the whole conversation, internal notes included. */
export async function GET(_request: Request, ctx: Ctx) {
  try {
    const tenant = await getTenantContext();
    if (!hasPermission(tenant, "tickets.read")) throw new CrudError(403, "Forbidden");
    const { id } = await ctx.params;
    return Response.json(await listComments(id, { includeInternal: true, companyId: tenant.companyId }), { headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Staff reply ({ body, isInternal }). */
export async function POST(request: Request, ctx: Ctx) {
  try {
    assertSameOrigin(request);
    const tenant = await getTenantContext();
    if (!hasPermission(tenant, "tickets.manage")) throw new CrudError(403, "You are not allowed to reply to tickets");
    const { id } = await ctx.params;
    await addStaffComment(tenant.companyId, tenant.userId, id, await readJson(request));
    return Response.json(await listComments(id, { includeInternal: true, companyId: tenant.companyId }), { status: 201, headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}
