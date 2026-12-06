import type { Metadata } from "next";
import { Suspense } from "react";
import { EntityFormPage } from "@/components/crud/EntityFormPage";
import { FormSkeleton } from "@/components/crud/FormSkeleton";
import { TicketConversation } from "@/components/tickets/TicketConversation";

export const metadata: Metadata = { title: "Ticket" };

export default function Page() {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <div className="space-y-6">
        <EntityFormPage entitySet="Tickets" />
        <TicketConversation />
      </div>
    </Suspense>
  );
}
