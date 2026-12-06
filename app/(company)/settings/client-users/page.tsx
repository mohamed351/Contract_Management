import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { RequirePermission } from "@/components/shell/RequirePermission";
import { ClientUsersGrid } from "@/components/grids";

export const metadata: Metadata = { title: "Portal users" };

export default function Page() {
  return (
    <>
      <PageHeader title="Portal users" subtitle="Client contacts who sign in to the client portal to follow their projects, contracts and tickets." />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <RequirePermission permission="clients.manage">
          <ClientUsersGrid />
        </RequirePermission>
      </Suspense>
    </>
  );
}
