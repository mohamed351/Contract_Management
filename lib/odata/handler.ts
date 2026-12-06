import "server-only";
import { unstable_rethrow } from "next/navigation";
import { getTenantContext, hasPermission, UnauthorizedError } from "@/lib/tenant";
import { canonicalName, entitySets, getEntitySet } from "./entities";
import { ODataError } from "./filter-parser";
import { buildQuery, toDto } from "./query";

const HEADERS = { "OData-Version": "4.0", "Cache-Control": "no-store" };

function serviceRoot(url: URL) {
  return `${url.origin}/api/odata`;
}

export function odataError(err: unknown) {
  unstable_rethrow(err); // let Next.js handle its own control-flow errors (e.g. prerender bailout)
  const status = err instanceof ODataError ? 400 : err instanceof UnauthorizedError ? 401 : 500;
  if (status === 500) console.error("[odata]", err);
  const message = status === 500 ? "Internal server error" : (err as Error).message;
  return Response.json(
    { error: { code: String(status), message } },
    { status, headers: HEADERS },
  );
}

/** GET /api/odata — OData service document (lists entity sets; used by the report designer). */
export async function serviceDocument(request: Request) {
  try {
    await getTenantContext();
    const root = serviceRoot(new URL(request.url));
    return Response.json(
      {
        "@odata.context": `${root}/$metadata`,
        value: Object.keys(entitySets).map((name) => ({ name, kind: "EntitySet", url: name })),
      },
      { headers: HEADERS },
    );
  } catch (err) {
    return odataError(err);
  }
}

/** GET /api/odata/<EntitySet>?$filter&$orderby&$top&$skip&$count&$select&$search */
export async function queryEntitySet(request: Request, entity: string) {
  try {
    const ctx = await getTenantContext();
    const set = getEntitySet(entity);
    if (!set) {
      return Response.json(
        { error: { code: "404", message: `Entity set '${entity}' not found` } },
        { status: 404, headers: HEADERS },
      );
    }
    if (!hasPermission(ctx, set.permission)) {
      return Response.json({ error: { code: "403", message: "Forbidden" } }, { status: 403, headers: HEADERS });
    }

    const url = new URL(request.url);
    const p = url.searchParams;
    const q = buildQuery(set, ctx.companyId, {
      filter: p.get("$filter"),
      search: p.get("$search"),
      orderby: p.get("$orderby"),
      select: p.get("$select"),
      top: p.get("$top"),
      skip: p.get("$skip"),
    });
    const wantCount = p.get("$count")?.toLowerCase() === "true";

    const delegate = set.delegate();
    // Fetch one extra row when server-paging so we know whether a next page exists.
    const [rows, count] = await Promise.all([
      delegate.findMany({
        where: q.where,
        orderBy: q.orderBy,
        select: q.select,
        skip: q.skip,
        take: q.serverPaged ? q.take + 1 : q.take,
      }),
      wantCount ? delegate.count({ where: q.where }) : Promise.resolve(undefined),
    ]);

    const hasMore = q.serverPaged && rows.length > q.take;
    const page = hasMore ? rows.slice(0, q.take) : rows;
    const name = canonicalName(entity);

    const body: Record<string, unknown> = {
      "@odata.context": `${serviceRoot(url)}/$metadata#${name}`,
    };
    if (count !== undefined) body["@odata.count"] = count;
    body.value = page.map((r) => toDto(set, r, q.fields));
    if (hasMore) {
      const next = new URL(url);
      next.searchParams.set("$skip", String(q.skip + q.take));
      body["@odata.nextLink"] = next.toString();
    }

    return Response.json(body, { headers: HEADERS });
  } catch (err) {
    return odataError(err);
  }
}

