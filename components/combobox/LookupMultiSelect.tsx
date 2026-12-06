"use client";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { LookupSelect } from "./LookupSelect";

type Label = { text: string; detail?: string };

export interface LookupMultiSelectProps {
  /** id of the search input, so <label htmlFor> works. */
  id: string;
  entitySet: string;
  displayMember: string;
  searchFields?: string[];
  detailMember?: string;
  value: string[];
  onChange: (value: string[]) => void;
  /** Most items that can be chosen. */
  max?: number;
  invalid?: boolean;
  describedBy?: string;
  placeholder?: string;
}

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * Several rows of another entity set: chosen rows are chips, new ones are added
 * through the paged, server-searched LookupSelect (chosen ids are hidden from its list).
 */
export function LookupMultiSelect({
  id,
  entitySet,
  displayMember,
  searchFields,
  detailMember,
  value,
  onChange,
  max,
  invalid,
  describedBy,
  placeholder = "Search to add…",
}: LookupMultiSelectProps) {
  const [labels, setLabels] = useState<Record<string, Label>>({});

  // Resolve names for ids we have not seen yet (e.g. a record loaded for editing).
  const missing = value.filter((v) => !labels[v]);
  const missingKey = missing.join(",");
  useEffect(() => {
    if (!missingKey) return;
    const ids = missingKey.split(",");
    const select = [...new Set(["id", displayMember, ...(detailMember ? [detailMember] : [])])].join(",");
    const qs = new URLSearchParams({ $filter: ids.map((x) => `id eq ${quote(x)}`).join(" or "), $select: select, $top: String(ids.length) });
    const ctrl = new AbortController();
    fetch(`/api/odata/${entitySet}?${qs}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.statusText))))
      .then((body: { value: Record<string, unknown>[] }) => {
        setLabels((prev) => {
          const next = { ...prev };
          for (const row of body.value) next[String(row.id)] = toLabel(row, displayMember, detailMember);
          // Ids that no longer exist still get a chip so they can be removed.
          for (const x of ids) next[x] ??= { text: "(not found)" };
          return next;
        });
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [missingKey, entitySet, displayMember, detailMember]);

  const add = (picked: string, row: Record<string, unknown> | null) => {
    if (!picked || value.includes(picked)) return;
    if (row) setLabels((prev) => ({ ...prev, [picked]: toLabel(row, displayMember, detailMember) }));
    onChange([...value, picked]);
  };
  const remove = (x: string) => onChange(value.filter((v) => v !== x));
  const full = max !== undefined && value.length >= max;

  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label="Selected">
          {value.map((x) => {
            const l = labels[x];
            return (
              <li
                key={x}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 py-1 ps-3 pe-1 text-sm text-fg"
              >
                <span className="truncate" dir="auto">
                  {l ? l.text : <span className="text-muted">Loading…</span>}
                  {l?.detail && <span className="ms-1.5 text-xs text-muted">{l.detail}</span>}
                </span>
                <button
                  type="button"
                  onClick={() => remove(x)}
                  className="grid size-5 shrink-0 place-items-center rounded-full text-muted hover:bg-danger/15 hover:text-danger"
                  aria-label={`Remove ${l?.text ?? "item"}`}
                >
                  <X size={13} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <LookupSelect
        id={id}
        entitySet={entitySet}
        displayMember={displayMember}
        searchFields={searchFields}
        detailMember={detailMember}
        value=""
        onChange={add}
        exclude={value}
        clearOnSelect
        disabled={full}
        invalid={invalid}
        describedBy={describedBy}
        placeholder={full ? `Maximum of ${max} reached` : placeholder}
      />
    </div>
  );
}

function toLabel(row: Record<string, unknown>, display: string, detail?: string): Label {
  const d = detail ? row[detail] : null;
  return { text: String(row[display] ?? ""), detail: d == null || d === "" ? undefined : String(d) };
}
