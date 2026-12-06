import type { ColumnType } from "./odata";

/**
 * Display formatting.
 * Numbers: "N0" / "N2" (grouped, n decimals), "C2" (currency), "P0" (percent of a 0–100 value).
 * Dates:   "date" (default, 24 Mar 2026) or "datetime".
 */
export function formatValue(value: unknown, type: ColumnType = "string", format?: string, currency = "USD"): string {
  if (value === null || value === undefined || value === "") return "";

  if (type === "number") {
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(n)) return String(value);
    const m = /^([NCP])(\d+)$/.exec(format ?? "");
    const digits = m ? Number(m[2]) : undefined;
    const opts: Intl.NumberFormatOptions = { minimumFractionDigits: digits, maximumFractionDigits: digits ?? 2 };
    if (m?.[1] === "C") return new Intl.NumberFormat("en-US", { ...opts, style: "currency", currency }).format(n);
    if (m?.[1] === "P") return new Intl.NumberFormat("en-US", { ...opts, style: "percent" }).format(n / 100);
    return new Intl.NumberFormat("en-US", opts).format(n);
  }

  if (type === "date") {
    const d = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      ...(format === "datetime" ? { hour: "2-digit", minute: "2-digit" } : {}),
    });
  }

  if (type === "boolean") return value ? "Yes" : "No";
  return String(value);
}

/** Plain value for CSV export (dates as ISO yyyy-mm-dd, numbers unformatted). */
export function exportValue(value: unknown, type: ColumnType = "string"): string {
  if (value === null || value === undefined) return "";
  if (type === "date") {
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? String(value) : d.toISOString().slice(0, 10);
  }
  return String(value);
}
