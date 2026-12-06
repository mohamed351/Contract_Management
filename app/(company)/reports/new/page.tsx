import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { ReportDesigner } from "@/components/reports/ReportDesigner";

export const metadata: Metadata = { title: "New report" };

export default function NewReportPage() {
  return (
    <>
      <PageHeader title="New report" subtitle="Pick an entity set from the OData data source, lay out the bands, then Save." />
      <Suspense fallback={<div className="card h-[calc(100vh-11rem)] animate-pulse" />}>
        <ReportDesigner />
      </Suspense>
    </>
  );
}
