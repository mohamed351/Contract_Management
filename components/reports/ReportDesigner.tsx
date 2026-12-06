"use client";
import { MyReportDesigner, type MyReportDefinition } from "react-my-report";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** OData service root — the designer lists its entity sets (Projects, Tasks, …). */
const ODATA_ROOT = "/api/odata";

const band = (type: string, height: number) => ({
  id: `band_${type}`, // unique within the report; deterministic so prerendering stays pure
  type,
  height,
  visible: true,
  elements: [],
});

/**
 * Starter definition for new reports: blank A4 layout whose own data source is this
 * workspace's OData service (saved with the report, unlike the `datasource` prop override).
 * Change the entity set from the designer's "Data source…" dialog.
 */
function starterReport(): MyReportDefinition {
  return {
    version: 1,
    name: "New Report",
    page: { width: 794, height: 1123, marginTop: 38, marginBottom: 38, marginLeft: 38, marginRight: 38 },
    dataSource: {
      type: "odata", url: ODATA_ROOT, entitySet: "Projects", inline: "", dataPath: "", headers: "",
      select: "", filter: "", orderby: "", expand: "", top: null, maxRows: 5000,
    },
    groups: [],
    sort: [],
    bands: [band("reportHeader", 60), band("pageHeader", 30), band("detail", 24), band("pageFooter", 30), band("reportFooter", 40)],
  };
}

type Status = { kind: "idle" | "saving" | "saved" | "error"; message?: string };

/**
 * Report designer backed by /api/reports.
 * - /reports/new         → creates a report on first Save
 * - /reports/[id]/design → loads and updates an existing report
 */
export function ReportDesigner() {
  const params = useParams<{ id?: string }>();
  const router = useRouter();
  const id = params.id;
  const [report, setReport] = useState<MyReportDefinition | null>(() => (id ? null : starterReport()));
  const [loading, setLoading] = useState(Boolean(id));
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    fetch(`/api/reports/${id}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? r.statusText);
        if (!cancelled) setReport(body.definition);
      })
      .catch((e) => !cancelled && setStatus({ kind: "error", message: e.message }))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const save = async (definition: MyReportDefinition) => {
    setStatus({ kind: "saving" });
    try {
      const res = await fetch(id ? `/api/reports/${id}` : "/api/reports", {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: definition.name, definition }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? res.statusText);
      setStatus({ kind: "saved", message: `Saved "${body.name}"` });
      if (!id) router.replace(`/reports/${body.id}/design`);
    } catch (e) {
      setStatus({ kind: "error", message: (e as Error).message });
    }
  };

  if (loading) return <div className="card h-[calc(100vh-11rem)] animate-pulse" />;

  return (
    <div className="space-y-2">
      {status.kind !== "idle" && (
        <p className={`text-sm ${status.kind === "error" ? "text-danger" : "text-muted"}`} role="status">
          {status.kind === "saving" ? "Saving…" : status.message}
        </p>
      )}
      <MyReportDesigner
        key={id ?? "new"}
        report={report}
        brand="ArabComputers Reports"
        download={false}
        viewerUrl={id ? `/reports/${id}` : undefined}
        onSave={save}
        onLoadError={(m) => setStatus({ kind: "error", message: m })}
        className="card overflow-hidden"
        style={{ height: "calc(100vh - 11rem)" }}
      />
    </div>
  );
}
