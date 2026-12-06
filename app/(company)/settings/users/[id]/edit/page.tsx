import type { Metadata } from "next";
import { Suspense } from "react";
import { EntityFormPage } from "@/components/crud/EntityFormPage";
import { FormSkeleton } from "@/components/crud/FormSkeleton";
import { RequirePermission } from "@/components/shell/RequirePermission";

export const metadata: Metadata = { title: "Edit user" };

export default function Page() {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <RequirePermission permission="members.manage">
        <EntityFormPage entitySet="Members" />
      </RequirePermission>
    </Suspense>
  );
}
