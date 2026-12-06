import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { ClientsGrid } from "@/components/grids";

export const metadata: Metadata = { title: "Clients" };

export default function Page() {
  return (
    <>
      <PageHeader title="Clients" subtitle="Client organisations and their contacts." />
      {/* The grid reads ?notice=… (request data), so it streams in after the static shell. */}
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <ClientsGrid />
      </Suspense>
    </>
  );
}
