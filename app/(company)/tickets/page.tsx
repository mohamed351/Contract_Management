import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { RequirePermission } from "@/components/shell/RequirePermission";
import { TicketsGrid } from "@/components/grids";

export const metadata: Metadata = { title: "Tickets" };

export default function Page() {
  return (
    <>
      <PageHeader title="Tickets" subtitle="Support requests from clients (portal) and staff." />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <RequirePermission permission="tickets.read">
          <TicketsGrid />
        </RequirePermission>
      </Suspense>
    </>
  );
}
