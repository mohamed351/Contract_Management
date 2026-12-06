import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientPortalUsers } from "@/components/clients/ClientPortalUsers";
import { EntityFormPage } from "@/components/crud/EntityFormPage";
import { FormSkeleton } from "@/components/crud/FormSkeleton";

export const metadata: Metadata = { title: "Edit client" };

export default function Page() {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <div className="space-y-6">
        <EntityFormPage entitySet="Clients" />
        <ClientPortalUsers />
      </div>
    </Suspense>
  );
}
