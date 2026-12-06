import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { NewTicketForm } from "@/components/portal/NewTicketForm";
import { PageHeader } from "@/components/shell/PageHeader";
import { requirePortalContext } from "@/lib/portal";
import { portalProjectOptions } from "@/lib/portal-data";

export const metadata: Metadata = { title: "New ticket" };

async function Form({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requirePortalContext();
  const [projects, sp] = await Promise.all([portalProjectOptions(ctx), searchParams]);
  const preset = typeof sp.projectId === "string" ? sp.projectId : undefined;
  return <NewTicketForm projects={projects} presetProjectId={preset} />;
}

export default function Page({ searchParams }: PageProps<"/portal/tickets/new">) {
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/portal/tickets" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium">
        <ArrowLeft size={16} className="rtl:rotate-180" /> Support
      </Link>
      <PageHeader title="New ticket" subtitle="Tell us what you need. You'll get our replies here." />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
