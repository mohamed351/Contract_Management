import type { Metadata } from "next";
import { Suspense } from "react";
import { EntityFormPage } from "@/components/crud/EntityFormPage";
import { FormSkeleton } from "@/components/crud/FormSkeleton";
import { RequirePermission } from "@/components/shell/RequirePermission";

export const metadata: Metadata = { title: "Edit portal user" };

export default function Page() {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <RequirePermission permission="clients.manage">
        <EntityFormPage entitySet="ClientUsers" />
      </RequirePermission>
    </Suspense>
  );
}
