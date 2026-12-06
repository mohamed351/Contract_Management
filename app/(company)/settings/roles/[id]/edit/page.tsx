import type { Metadata } from "next";
import { Suspense } from "react";
import { EntityFormPage } from "@/components/crud/EntityFormPage";
import { FormSkeleton } from "@/components/crud/FormSkeleton";
import { RequirePermission } from "@/components/shell/RequirePermission";

export const metadata: Metadata = { title: "Edit role" };

export default function Page() {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <RequirePermission permission="roles.manage">
        <EntityFormPage entitySet="Roles" />
      </RequirePermission>
    </Suspense>
  );
}
