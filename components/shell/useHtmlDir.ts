"use client";
import { useSyncExternalStore } from "react";

/** Live value of <html dir>, kept in sync when the direction toggle changes it. */
function subscribe(cb: () => void) {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["dir", "class"] });
  return () => obs.disconnect();
}

export function useHtmlDir(): "ltr" | "rtl" {
  return useSyncExternalStore(
    subscribe,
    () => (document.documentElement.dir === "rtl" ? "rtl" : "ltr"),
    () => "ltr",
  );
}

export function useIsDark(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.classList.contains("dark-only"),
    () => false,
  );
}
