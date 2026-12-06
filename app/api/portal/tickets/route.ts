import { assertSameOrigin, errorResponse, NO_STORE, readJson } from "@/lib/crud/handler";
import { getPortalContext } from "@/lib/portal";
import { createPortalTicket } from "@/lib/tickets";

/** Client user opens a ticket: { subject, body, category, priority, projectId? } → 201 { id, number } */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ctx = await getPortalContext();
    const ticket = await createPortalTicket(ctx, await readJson(request));
    return Response.json(ticket, { status: 201, headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}
