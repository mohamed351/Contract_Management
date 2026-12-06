import { ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { hasPermission, requireTenantContext } from "@/lib/tenant";

/**
 * Server-side page guard (the API enforces the same permission on every request;
 * this just shows a clear message instead of an empty grid). Render inside <Suspense>.
 */
export async function RequirePermission({ permission, children }: { permission: string; children: ReactNode }) {
  const ctx = await requireTenantContext();
  if (hasPermission(ctx, permission)) return children;
  return (
    <div className="card flex flex-col items-center gap-3 p-10 text-center">
      <ShieldAlert size={36} className="text-warning" />
      <p className="font-semibold text-heading">You don&apos;t have access to this page</p>
      <p className="text-sm text-muted">It needs the <code className="font-mono">{permission}</code> permission. Ask your administrator.</p>
    </div>
  );
}
