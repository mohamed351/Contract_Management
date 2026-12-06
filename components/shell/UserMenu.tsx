"use client";
import { ChevronDown, LogOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function UserMenu({ name, email, roles }: { name: string; email: string; roles: string[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-hover"
      >
        <span className="grid size-8 place-items-center rounded-full bg-brand-default text-xs font-bold text-white">{initials}</span>
        <span className="hidden text-start sm:block">
          <bdi className="block max-w-40 truncate text-sm font-semibold text-heading">{name}</bdi>
          <span className="block max-w-40 truncate text-xs text-muted">{roles.join(", ") || "No role"}</span>
        </span>
        <ChevronDown size={14} className="text-muted" />
      </button>
      {open && (
        <div role="menu" className="absolute end-0 z-30 mt-2 w-64 rounded-xl border border-line bg-surface p-2 shadow-lg">
          <div className="border-b border-line px-3 pt-1 pb-3">
            <bdi className="block truncate text-sm font-semibold text-heading">{name}</bdi>
            <span className="block truncate text-xs text-muted" dir="ltr">{email}</span>
          </div>
          <form action="/api/auth/logout" method="post" className="pt-2">
            <button type="submit" role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger/10">
              <LogOut size={16} className="rtl:rotate-180" /> Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
