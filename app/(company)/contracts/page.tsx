import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { ContractsGrid } from "@/components/grids";

export const metadata: Metadata = { title: "Contracts" };

export default function Page() {
  return (
    <>
      <PageHeader title="Contracts" subtitle="Agreements, values and expiry dates." />
      {/* The grid reads ?notice=… (request data), so it streams in after the static shell. */}
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <ContractsGrid />
      </Suspense>
    </>
  );
}
