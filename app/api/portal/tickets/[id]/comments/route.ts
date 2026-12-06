import { assertSameOrigin, errorResponse, NO_STORE, readJson } from "@/lib/crud/handler";
import { getPortalContext } from "@/lib/portal";
import { addPortalComment } from "@/lib/tickets";

/** Client reply: { body } → 201 */
export async function POST(request: Request, ctx: RouteContext<"/api/portal/tickets/[id]/comments">) {
  try {
    assertSameOrigin(request);
    const portal = await getPortalContext();
    const { id } = await ctx.params;
    await addPortalComment(portal, id, await readJson(request));
    return Response.json({ ok: true }, { status: 201, headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}
