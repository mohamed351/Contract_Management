import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { CostRequestsGrid } from "@/components/grids";

export const metadata: Metadata = { title: "Cost Requests" };

export default function Page() {
  return (
    <>
      <PageHeader title="Cost Requests" subtitle="Additional-cost and scope-change requests." />
      {/* The grid reads ?notice=… (request data), so it streams in after the static shell. */}
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <CostRequestsGrid />
      </Suspense>
    </>
  );
}
