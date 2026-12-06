"use client";
import { Languages, Moon, Sun } from "lucide-react";
import { useHtmlDir, useIsDark } from "./useHtmlDir";

/** Toggles dark mode (html.dark-only) and remembers the choice. */
export function ThemeToggle() {
  const dark = useIsDark();
  const toggle = () => {
    const html = document.documentElement;
    const next = !html.classList.contains("dark-only");
    html.classList.toggle("dark-only", next);
    localStorage.setItem("layout_version", next ? "dark-only" : "light");
  };
  return (
    <button type="button" onClick={toggle} className="rounded-lg p-2 text-muted hover:bg-surface-hover hover:text-primary" aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

export function DirToggle() {
  const dir = useHtmlDir();
  const toggle = () => {
    const html = document.documentElement;
    const next = html.dir === "rtl" ? "ltr" : "rtl";
    html.dir = next;
    html.lang = next === "rtl" ? "ar" : "en";
    localStorage.setItem("dir", next);
  };
  return (
    <button type="button" onClick={toggle} className="flex items-center gap-1 rounded-lg p-2 text-sm text-muted hover:bg-surface-hover hover:text-primary" aria-label="Toggle text direction" title="LTR / RTL">
      <Languages size={18} />
      <span className="font-semibold">{dir === "rtl" ? "EN" : "ع"}</span>
    </button>
  );
}
