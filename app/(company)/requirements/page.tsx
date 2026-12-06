import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { RequirementsGrid } from "@/components/grids";

export const metadata: Metadata = { title: "Requirements" };

export default function Page() {
  return (
    <>
      <PageHeader title="Requirements" subtitle="Client requirements and their verification status." />
      {/* The grid reads ?notice=… (request data), so it streams in after the static shell. */}
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <RequirementsGrid />
      </Suspense>
    </>
  );
}
