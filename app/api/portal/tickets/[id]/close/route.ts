import { assertSameOrigin, errorResponse, NO_STORE } from "@/lib/crud/handler";
import { getPortalContext } from "@/lib/portal";
import { closePortalTicket } from "@/lib/tickets";

/** The client marks their ticket as solved. */
export async function POST(request: Request, ctx: RouteContext<"/api/portal/tickets/[id]/close">) {
  try {
    assertSameOrigin(request);
    const portal = await getPortalContext();
    const { id } = await ctx.params;
    await closePortalTicket(portal, id);
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}
