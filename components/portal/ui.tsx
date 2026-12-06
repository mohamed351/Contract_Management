import type { ReactNode } from "react";

export const fmtDate = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";

export const fmtDateTime = (d: Date | string) =>
  new Date(d).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

export const money = (v: number | null, currency: string) =>
  v == null ? "—" : `${v.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`;

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const v = Math.min(100, Math.max(0, value));
  return (
    <div className="flex items-center gap-3">
      <div
        className="h-2 w-full rounded-full bg-surface-alt"
        role="progressbar"
        aria-valuenow={v}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? "Progress"}
      >
        <div className="h-2 rounded-full bg-accent transition-all" style={{ width: `${v}%` }} />
      </div>
      <span className="w-10 text-end text-sm font-semibold text-heading">{v}%</span>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-6 py-8 text-center text-sm text-muted">{children}</p>;
}

export function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      <header className="flex items-center justify-between gap-3 border-b border-line px-6 py-4">
        <h2 className="font-bold text-heading">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}
