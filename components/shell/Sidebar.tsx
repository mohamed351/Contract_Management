"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import {
  BarChart3, Briefcase, CheckSquare, ClipboardCheck, Coins, FileSignature, LayoutDashboard, LifeBuoy, Receipt, ShieldCheck, UserCog, UserRoundCheck, Users,
  type LucideIcon,
} from "lucide-react";

type Item = { href: string; label: string; icon: LucideIcon; permission: string };

/** Each link shows only when the user has its permission ("" = everyone). */
const NAV: { title?: string; items: Item[] }[] = [
  {
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard, permission: "" },
      { href: "/projects", label: "Projects", icon: Briefcase, permission: "projects.read" },
      { href: "/tasks", label: "Tasks", icon: CheckSquare, permission: "tasks.read" },
      { href: "/requirements", label: "Requirements", icon: ClipboardCheck, permission: "requirements.read" },
      { href: "/contracts", label: "Contracts", icon: FileSignature, permission: "contracts.read" },
      { href: "/cost-requests", label: "Cost Requests", icon: Receipt, permission: "costs.read" },
      { href: "/tickets", label: "Tickets", icon: LifeBuoy, permission: "tickets.read" },
      { href: "/clients", label: "Clients", icon: Users, permission: "clients.read" },
      { href: "/reports", label: "Reports", icon: BarChart3, permission: "reports.read" },
    ],
  },
  {
    title: "Settings",
    items: [
      { href: "/settings/users", label: "Users", icon: UserCog, permission: "members.manage" },
      { href: "/settings/roles", label: "Roles", icon: ShieldCheck, permission: "roles.manage" },
      { href: "/settings/client-users", label: "Portal users", icon: UserRoundCheck, permission: "clients.manage" },
      { href: "/settings/currencies", label: "Currencies", icon: Coins, permission: "currencies.manage" },
    ],
  },
];

const allows = (perms: readonly string[], key: string) => !key || perms.includes("*") || perms.includes(key);

function NavLinks({ pathname, permissions }: { pathname: string | null; permissions: readonly string[] }) {
  return (
    <>
      {NAV.map((group, gi) => {
        const items = group.items.filter((i) => allows(permissions, i.permission));
        if (!items.length) return null;
        return (
          <div key={gi} className="space-y-1">
            {group.title && <p className="px-3 pt-5 pb-1 text-[11px] font-bold uppercase tracking-wider text-white/40">{group.title}</p>}
            {items.map(({ href, label, icon: Icon }) => {
              const active = pathname !== null && (href === "/" ? pathname === "/" : pathname.startsWith(href));
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active ? "bg-brand-secondary text-white" : "text-white/75 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <Icon size={18} className={active ? "text-white" : "text-accent"} />
                  {label}
                </Link>
              );
            })}
          </div>
        );
      })}
    </>
  );
}

function ActiveNavLinks({ permissions }: { permissions: readonly string[] }) {
  return <NavLinks pathname={usePathname()} permissions={permissions} />;
}

/** `permissions` null = still loading (placeholder rows). */
export function Sidebar({ permissions }: { permissions: readonly string[] | null }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-sidebar text-white/75 lg:flex">
      <div className="flex h-16 items-center gap-2 border-b border-white/10 px-5">
        <span className="grid size-8 place-items-center rounded-lg bg-accent text-sm font-black text-white">AC</span>
        <span className="text-sm font-bold text-white">ArabComputers</span>
      </div>
      <nav className="flex-1 overflow-y-auto p-3">
        {permissions === null ? (
          <div className="space-y-2">
            {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-9 animate-pulse rounded-lg bg-white/5" />)}
          </div>
        ) : (
          // The pathname is request data on dynamic routes; the fallback is the same nav without highlight.
          <Suspense fallback={<NavLinks pathname={null} permissions={permissions} />}>
            <ActiveNavLinks permissions={permissions} />
          </Suspense>
        )}
      </nav>
      <p className="border-t border-white/10 p-4 text-xs text-white/40">v0.1 · development</p>
    </aside>
  );
}
