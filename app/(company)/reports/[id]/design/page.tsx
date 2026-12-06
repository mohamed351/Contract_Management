import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { ReportDesigner } from "@/components/reports/ReportDesigner";

export const metadata: Metadata = { title: "Report designer" };

export default function DesignReportPage() {
  return (
    <>
      <PageHeader title="Report designer" />
      <Suspense fallback={<div className="card h-[calc(100vh-11rem)] animate-pulse" />}>
        <ReportDesigner />
      </Suspense>
    </>
  );
}
