import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { TasksGrid } from "@/components/grids";

export const metadata: Metadata = { title: "Tasks" };

export default function Page() {
  return (
    <>
      <PageHeader title="Tasks" subtitle="Work items across every project." />
      {/* The grid reads ?notice=… (request data), so it streams in after the static shell. */}
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <TasksGrid />
      </Suspense>
    </>
  );
}
