import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportViewer } from "@/components/reports/ReportViewer";

export const metadata: Metadata = { title: "Report" };

export default function ViewReportPage() {
  return (
    <Suspense fallback={<div className="card h-[calc(100vh-11rem)] animate-pulse" />}>
      <ReportViewer />
    </Suspense>
  );
}
