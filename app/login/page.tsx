import type { Metadata } from "next";
import { Suspense } from "react";
import { FileSignature, ShieldCheck, Users } from "lucide-react";
import { DirToggle, ThemeToggle } from "@/components/shell/ThemeToggle";
import { isGoogleEnabled } from "@/lib/auth/google";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  // Read when the page is built; set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET before `next build`.
  const google = isGoogleEnabled();
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-12 text-white lg:flex">
        <div className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-lg bg-accent text-sm font-black">AC</span>
          <span className="font-bold">ArabComputers</span>
        </div>
        <div className="max-w-md space-y-6">
          <h1 className="text-3xl font-bold leading-tight">Contracts, projects and costs — in one place.</h1>
          <ul className="space-y-4 text-sm text-white/75">
            <li className="flex gap-3"><FileSignature size={18} className="shrink-0 text-accent" /> Track contracts, renewals and approvals.</li>
            <li className="flex gap-3"><Users size={18} className="shrink-0 text-accent" /> Work with clients on requirements and cost requests.</li>
            <li className="flex gap-3"><ShieldCheck size={18} className="shrink-0 text-accent" /> Each company&apos;s data is isolated; access follows roles.</li>
          </ul>
        </div>
        <p className="text-xs text-white/40">© {2026} ArabComputers</p>
        <div className="pointer-events-none absolute -end-24 -bottom-24 size-80 rounded-full bg-accent/20 blur-3xl" />
      </section>

      <section className="flex flex-col">
        <div className="flex justify-end gap-1 p-4">
          <DirToggle />
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center px-6 pb-16">
          <div className="w-full max-w-sm">
            <h2 className="page-title">Sign in</h2>
            <p className="mt-1 mb-8 text-sm text-muted">Use your username or email, or your Google account.</p>
            <Suspense fallback={<div className="h-72 animate-pulse rounded-xl bg-surface-alt" />}>
              <LoginForm googleEnabled={google} />
            </Suspense>
          </div>
        </div>
      </section>
    </div>
  );
}
