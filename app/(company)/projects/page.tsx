import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { ProjectsGrid } from "@/components/grids";

export const metadata: Metadata = { title: "Projects" };

export default function Page() {
  return (
    <>
      <PageHeader title="Projects" subtitle="All projects in your workspace." />
      {/* The grid reads ?notice=… (request data), so it streams in after the static shell. */}
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <ProjectsGrid />
      </Suspense>
    </>
  );
}
