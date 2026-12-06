import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { RequirePermission } from "@/components/shell/RequirePermission";
import { CurrenciesGrid } from "@/components/grids";

export const metadata: Metadata = { title: "Currencies" };

export default function Page() {
  return (
    <>
      <PageHeader title="Currencies" subtitle="Currencies used on contracts and cost requests, with exchange rates to the default currency." />
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <RequirePermission permission="currencies.manage">
          <CurrenciesGrid />
        </RequirePermission>
      </Suspense>
    </>
  );
}
