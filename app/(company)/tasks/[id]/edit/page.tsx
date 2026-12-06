import type { Metadata } from "next";
import { Suspense } from "react";
import { EntityFormPage } from "@/components/crud/EntityFormPage";
import { FormSkeleton } from "@/components/crud/FormSkeleton";

export const metadata: Metadata = { title: "Edit task" };

export default function Page() {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <EntityFormPage entitySet="Tasks" />
    </Suspense>
  );
}
