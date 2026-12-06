import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { RequirePermission } from "@/components/shell/RequirePermission";
import { MembersGrid } from "@/components/grids";

export const metadata: Metadata = { title: "Users" };

export default function Page() {
  return (
    <>
      <PageHeader title="Users" subtitle="People who can sign in to this company, and their roles." />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <RequirePermission permission="members.manage">
          <MembersGrid />
        </RequirePermission>
      </Suspense>
    </>
  );
}
