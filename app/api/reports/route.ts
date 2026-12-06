import { db, errorResponse, HttpError, parseReportInput, reportSummarySelect, requireReportsContext } from "@/lib/reports";

/** GET /api/reports — reports of the current tenant. */
export async function GET() {
  try {
    const ctx = await requireReportsContext("reports.read");
    const reports = await db.reportDefinition.findMany({
      where: { companyId: ctx.companyId },
      select: reportSummarySelect,
      orderBy: { name: "asc" },
    });
    return Response.json(reports);
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST /api/reports — { name, description?, entitySet?, definition } */
export async function POST(request: Request) {
  try {
    const ctx = await requireReportsContext("reports.design");
    const input = parseReportInput(await request.json().catch(() => null));
    const exists = await db.reportDefinition.findUnique({
      where: { companyId_name: { companyId: ctx.companyId, name: input.name } },
      select: { id: true },
    });
    if (exists) throw new HttpError(409, `A report named "${input.name}" already exists`);
    const created = await db.reportDefinition.create({
      data: { ...input, companyId: ctx.companyId },
      select: reportSummarySelect,
    });
    return Response.json(created, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
