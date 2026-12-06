"use client";
import { Pencil, UserPlus, UserRoundCheck } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { StatusBadge } from "@/components/grid/StatusBadge";
import { useCan } from "@/components/shell/Permissions";

interface PortalUser {
  id: string;
  name: string | null;
  email: string;
  username: string | null;
  status: string;
  lastLoginAt: string | null;
}

/** Portal users of the client being edited, with a shortcut to add one. */
export function ClientPortalUsers() {
  const { id } = useParams<{ id: string }>();
  const canManage = useCan("clients.manage");
  const [rows, setRows] = useState<PortalUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!canManage) return;
    const ctrl = new AbortController();
    const q = new URLSearchParams({
      $filter: `clientId eq '${id.replace(/'/g, "''")}'`,
      $select: "id,name,email,username,status,lastLoginAt",
      $orderby: "email",
      $top: "100",
    });
    fetch(`/api/odata/ClientUsers?${q}`, { signal: ctrl.signal })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error(d?.error?.message ?? `${r.status} ${r.statusText}`);
        setRows(d.value);
      })
      .catch((e: Error) => e.name !== "AbortError" && setError(e.message));
    return () => ctrl.abort();
  }, [id, canManage]);

  if (!canManage) return null;
  return (
    <section className="card" aria-labelledby="portal-users-title">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
        <div>
          <h2 id="portal-users-title" className="flex items-center gap-2 font-bold text-heading"><UserRoundCheck size={18} /> Portal users</h2>
          <p className="mt-0.5 text-sm text-muted">Contacts who sign in to the client portal and see only this client&apos;s projects, contracts and tickets.</p>
        </div>
        <Link href={`/settings/client-users/new?clientId=${encodeURIComponent(id)}`} className="btn-outline">
          <UserPlus size={16} /> Add portal user
        </Link>
      </header>
      <div className="p-6">
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {!rows && !error && <div className="h-16 animate-pulse rounded-lg bg-surface-alt" />}
        {rows?.length === 0 && <p className="text-sm text-muted">No portal users yet.</p>}
        {rows && rows.length > 0 && (
          <ul className="divide-y divide-line">
            {rows.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-heading"><bdi>{u.name ?? u.email}</bdi></p>
                  <p className="text-xs text-muted">
                    {u.email}
                    {u.username && <> · @{u.username}</>}
                    {" · "}
                    {u.lastLoginAt ? `last sign-in ${new Date(u.lastLoginAt).toLocaleDateString("en-GB", { dateStyle: "medium" })}` : "never signed in"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge value={u.status} />
                  <Link href={`/settings/client-users/${u.id}/edit`} className="btn-outline px-2 py-1" aria-label={`Edit ${u.name ?? u.email}`}>
                    <Pencil size={14} />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
