import { Suspense } from "react";
import { Sidebar } from "@/components/shell/Sidebar";
import { DirToggle, ThemeToggle } from "@/components/shell/ThemeToggle";
import { PermissionsProvider } from "@/components/shell/Permissions";
import { UserMenu } from "@/components/shell/UserMenu";
import { requireTenantContext } from "@/lib/tenant";

/** Reads the session (request data), so it streams in behind Suspense. */
async function SidebarForUser() {
  const ctx = await requireTenantContext();
  return <Sidebar permissions={[...ctx.permissions]} />;
}

async function HeaderUser() {
  const ctx = await requireTenantContext();
  return (
    <>
      <span className="text-sm font-semibold text-heading">{ctx.companyName}</span>
      <div className="flex items-center gap-1">
        <DirToggle />
        <ThemeToggle />
        <UserMenu name={ctx.userName} email={ctx.email} roles={ctx.roleNames} />
      </div>
    </>
  );
}

export default function CompanyLayout({ children }: LayoutProps<"/">) {
  // Not awaited: client components unwrap it inside their own Suspense boundaries.
  const permissions = requireTenantContext().then((ctx) => [...ctx.permissions]);
  return (
    <PermissionsProvider permissions={permissions}>
    <div className="flex min-h-screen">
      <Suspense fallback={<Sidebar permissions={null} />}>
        <SidebarForUser />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-surface/95 px-6 backdrop-blur">
          <Suspense
            fallback={
              <>
                <span className="h-4 w-32 animate-pulse rounded bg-surface-alt" />
                <span className="h-8 w-40 animate-pulse rounded bg-surface-alt" />
              </>
            }
          >
            <HeaderUser />
          </Suspense>
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
    </PermissionsProvider>
  );
}
