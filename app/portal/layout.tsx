import { Suspense } from "react";
import { PortalNav } from "@/components/portal/PortalNav";
import { DirToggle, ThemeToggle } from "@/components/shell/ThemeToggle";
import { UserMenu } from "@/components/shell/UserMenu";
import { requirePortalContext } from "@/lib/portal";

/** Reads the session (request data), so it streams in behind Suspense. */
async function PortalHeaderUser() {
  const ctx = await requirePortalContext();
  return (
    <>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-heading">{ctx.clientName}</p>
        <p className="truncate text-xs text-muted">Client portal · {ctx.companyName}</p>
      </div>
      <div className="flex items-center gap-1">
        <DirToggle />
        <ThemeToggle />
        <UserMenu name={ctx.userName} email={ctx.email} roles={[`Client · ${ctx.clientName}`]} />
      </div>
    </>
  );
}

/** Client portal: one client's projects, contracts and support tickets (read-only except tickets). */
export default function PortalLayout({ children }: LayoutProps<"/portal">) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6">
          <Suspense
            fallback={
              <>
                <span className="h-4 w-40 animate-pulse rounded bg-surface-alt" />
                <span className="h-8 w-40 animate-pulse rounded bg-surface-alt" />
              </>
            }
          >
            <PortalHeaderUser />
          </Suspense>
        </div>
        <div className="mx-auto max-w-7xl px-4">
          <PortalNav />
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 p-6">{children}</main>
    </div>
  );
}
