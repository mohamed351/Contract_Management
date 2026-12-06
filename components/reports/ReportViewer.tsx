"use client";
import { MyReportViewer, type MyReportDefinition } from "react-my-report";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

export function ReportViewer() {
  const { id } = useParams<{ id: string }>();
  const [report, setReport] = useState<MyReportDefinition | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/reports/${id}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? r.statusText);
        if (!cancelled) setReport(body.definition);
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (error) return <p className="card p-5 text-danger">{error}</p>;
  if (!report) return <div className="card h-[calc(100vh-11rem)] animate-pulse" />;

  return (
    <MyReportViewer
      report={report}
      designerUrl={`/reports/${id}/design`}
      allowOpen={false}
      onLoadError={setError}
      className="card overflow-hidden"
      style={{ height: "calc(100vh - 11rem)" }}
    />
  );
}
