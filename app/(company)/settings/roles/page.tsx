import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { RequirePermission } from "@/components/shell/RequirePermission";
import { RolesGrid } from "@/components/grids";

export const metadata: Metadata = { title: "Roles" };

export default function Page() {
  return (
    <>
      <PageHeader title="Roles" subtitle="Roles group permissions; users get permissions through their roles." />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <RequirePermission permission="roles.manage">
          <RolesGrid />
        </RequirePermission>
      </Suspense>
    </>
  );
}
