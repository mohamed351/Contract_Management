"use client";
import { Briefcase, FileSignature, LayoutDashboard, LifeBuoy } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const LINKS = [
  { href: "/portal", label: "Overview", icon: LayoutDashboard },
  { href: "/portal/projects", label: "Projects", icon: Briefcase },
  { href: "/portal/contracts", label: "Contracts", icon: FileSignature },
  { href: "/portal/tickets", label: "Support", icon: LifeBuoy },
];

/** The active link depends on the URL, which may only be known at request time. */
export function PortalNav() {
  return (
    <Suspense fallback={<Links pathname={null} />}>
      <ActiveLinks />
    </Suspense>
  );
}

function ActiveLinks() {
  return <Links pathname={usePathname()} />;
}

function Links({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Portal" className="flex gap-1 overflow-x-auto">
      {LINKS.map(({ href, label, icon: Icon }) => {
        const active = pathname !== null && (href === "/portal" ? pathname === "/portal" : pathname.startsWith(href));
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors ${
              active ? "border-accent text-heading" : "border-transparent text-muted hover:text-heading"
            }`}
          >
            <Icon size={16} /> {label}
          </Link>
        );
      })}
    </nav>
  );
}
