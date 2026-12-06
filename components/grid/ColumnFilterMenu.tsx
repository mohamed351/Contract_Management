"use client";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { humanize } from "./StatusBadge";
import { OPERATORS, type ColumnFilter, type ColumnType, type FilterOperator } from "./odata";

const WIDTH = 256;

interface Props {
  field: string;
  headerText: string;
  type: ColumnType;
  values?: string[];
  current?: ColumnFilter;
  anchor: HTMLElement;
  onApply: (filter: ColumnFilter | null) => void;
  onClose: () => void;
}

/**
 * Filter popover for one column. Rendered in a portal with fixed positioning so the
 * grid's horizontal scroll container cannot clip it.
 */
export function ColumnFilterMenu({ field, headerText, type, values, current, anchor, onApply, onClose }: Props) {
  const ops = OPERATORS[type];
  const [operator, setOperator] = useState<FilterOperator>(current?.operator ?? ops[0].value);
  const [value, setValue] = useState<string>(
    current?.value === null || current?.value === undefined ? (type === "boolean" ? "true" : "") : String(current.value),
  );
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLFormElement>(null);

  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const rtl = getComputedStyle(anchor).direction === "rtl";
      // Align with the header cell's inline-end edge, kept inside the viewport.
      const left = rtl ? r.left : r.right - WIDTH;
      setPos({ top: r.bottom + 4, left: Math.min(Math.max(8, left), window.innerWidth - WIDTH - 8) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.contains(t)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchor, onClose]);

  const needsValue = operator !== "isnull" && operator !== "isnotnull";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (needsValue && value === "") return onApply(null);
    onApply({
      field,
      type,
      operator,
      value: !needsValue ? null : type === "number" ? Number(value) : type === "boolean" ? value === "true" : value,
    });
  };

  const input = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg outline-none focus:border-accent";

  return createPortal(
    <form
      ref={ref}
      onSubmit={submit}
      role="dialog"
      aria-label={`Filter ${headerText}`}
      className="fixed z-50 space-y-3 rounded-xl border border-line bg-surface p-3 shadow-xl"
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: WIDTH }}
    >
      <p className="text-xs font-bold uppercase tracking-wide text-heading">Filter · {headerText}</p>

      {ops.length > 1 && (
        <select className={input} value={operator} onChange={(e) => setOperator(e.target.value as FilterOperator)} aria-label="Operator">
          {ops.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      )}

      {needsValue &&
        (type === "enum" ? (
          <select className={input} value={value} onChange={(e) => setValue(e.target.value)} aria-label="Value" autoFocus>
            <option value="">— Any —</option>
            {(values ?? []).map((v) => (
              <option key={v} value={v}>{humanize(v)}</option>
            ))}
          </select>
        ) : type === "boolean" ? (
          <select className={input} value={value} onChange={(e) => setValue(e.target.value)} aria-label="Value" autoFocus>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        ) : (
          <input
            className={input}
            type={type === "number" ? "number" : type === "date" ? "date" : "text"}
            step="any"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Value"
            aria-label="Value"
            autoFocus
          />
        ))}

      <div className="flex justify-end gap-2">
        <button type="button" className="btn-outline px-3 py-1.5" onClick={() => onApply(null)} disabled={!current}>
          Clear
        </button>
        <button type="submit" className="btn-primary px-3 py-1.5">Filter</button>
      </div>
    </form>,
    document.body,
  );
}
