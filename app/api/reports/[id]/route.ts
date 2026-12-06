import type { NextRequest } from "next/server";
import { db, errorResponse, HttpError, parseReportInput, reportSummarySelect, requireReportsContext } from "@/lib/reports";

type Ctx = RouteContext<"/api/reports/[id]">;

/** GET /api/reports/:id — summary + parsed definition. */
export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const ctx = await requireReportsContext("reports.read");
    const { id } = await params;
    const report = await db.reportDefinition.findFirst({
      where: { id, companyId: ctx.companyId },
      select: { ...reportSummarySelect, definition: true },
    });
    if (!report) throw new HttpError(404, "Report not found");
    return Response.json({ ...report, definition: JSON.parse(report.definition) });
  } catch (err) {
    return errorResponse(err);
  }
}

/** PUT /api/reports/:id — replace name/description/definition. */
export async function PUT(request: NextRequest, { params }: Ctx) {
  try {
    const ctx = await requireReportsContext("reports.design");
    const { id } = await params;
    const input = parseReportInput(await request.json().catch(() => null));
    // updateMany scopes the write to the tenant in the same statement.
    const { count } = await db.reportDefinition.updateMany({
      where: { id, companyId: ctx.companyId },
      data: input,
    });
    if (count === 0) throw new HttpError(404, "Report not found");
    const report = await db.reportDefinition.findFirst({ where: { id, companyId: ctx.companyId }, select: reportSummarySelect });
    return Response.json(report);
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") return Response.json({ error: "A report with that name already exists" }, { status: 409 });
    return errorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  try {
    const ctx = await requireReportsContext("reports.design");
    const { id } = await params;
    const { count } = await db.reportDefinition.deleteMany({ where: { id, companyId: ctx.companyId } });
    if (count === 0) throw new HttpError(404, "Report not found");
    return new Response(null, { status: 204 });
  } catch (err) {
    return errorResponse(err);
  }
}
