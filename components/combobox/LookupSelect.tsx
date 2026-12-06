"use client";
import { useEffect, useRef } from "react";
import type { AdvancedComboBox } from "./vendor/advanced-combobox";

type Lib = typeof import("./vendor/advanced-combobox");

/** The library touches `window`/`document`, so it is loaded in the browser only (once). */
let libPromise: Promise<Lib> | null = null;
function loadLib(): Promise<Lib> {
  libPromise ??= import("./vendor/advanced-combobox.js").then((m) => ((m as { default?: Lib }).default ?? m) as Lib);
  return libPromise;
}

export interface LookupSelectProps {
  /** id given to the inner <input>, so <label htmlFor> works. */
  id: string;
  /** OData entity set, e.g. "Projects" → /api/odata/Projects */
  entitySet: string;
  /** Field shown in the list and searched. */
  displayMember: string;
  /** Extra fields searched (contains), e.g. ["code"]. */
  searchFields?: string[];
  /** Small secondary text under each option, e.g. "code". */
  detailMember?: string;
  /** Column used as the value (default "id"), e.g. "code". */
  valueMember?: string;
  /** Fixed conditions, e.g. [{ member: "isActive", value: true }]. */
  where?: { member: string; value: string | number | boolean }[];
  value: string;
  /** `row` is the picked row (with the selected fields), null when cleared. */
  onChange: (value: string, row: Record<string, unknown> | null) => void;
  /** Ids hidden from the list (e.g. already chosen in a multi-select). */
  exclude?: string[];
  /** Empty the box after each pick (used by LookupMultiSelect). */
  clearOnSelect?: boolean;
  /** Only rows where `member eq value` (e.g. requirements of the selected project). null value = no filter. */
  filter?: { member: string; value: string | null; label?: string; emptyMessage?: string };
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  pageSize?: number;
}

/**
 * Searchable dropdown with server-side paging over /api/odata/{entitySet}
 * (AdvancedComboBox from the web-paging-combobox kit, wrapped for React).
 * Only one page is in memory; typing searches the server; PageUp/PageDown and the
 * pager move through pages; the selected row is resolved by id even when it is not
 * on the first page.
 */
export function LookupSelect({
  id,
  entitySet,
  displayMember,
  searchFields,
  detailMember,
  value,
  onChange,
  filter,
  placeholder = "Search or select…",
  disabled,
  invalid,
  describedBy,
  pageSize = 15,
  exclude,
  clearOnSelect,
  valueMember = "id",
  where,
}: LookupSelectProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const comboRef = useRef<AdvancedComboBox | null>(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  const filterRef = useRef(filter);
  const disabledRef = useRef(disabled);
  const a11yRef = useRef({ invalid, describedBy });
  const excludeRef = useRef(exclude);
  const clearOnSelectRef = useRef(clearOnSelect);
  useEffect(() => {
    onChangeRef.current = onChange;
    valueRef.current = value;
    filterRef.current = filter;
    disabledRef.current = disabled;
    a11yRef.current = { invalid, describedBy };
    excludeRef.current = exclude;
    clearOnSelectRef.current = clearOnSelect;
  });
  // Stable key so an inline array prop does not re-create the combo on every render.
  const searchKey = (searchFields ?? []).join(",");
  const whereKey = JSON.stringify(where ?? []);

  // Create the combo once per data source.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let combo: AdvancedComboBox | null = null;

    loadLib().then(async ({ AdvancedComboBox, ODataDataProvider }) => {
      if (disposed) return;
      const extraSearch = searchKey ? searchKey.split(",") : [];
      const fixed = JSON.parse(whereKey) as NonNullable<LookupSelectProps["where"]>;
      const select = ["id", valueMember, displayMember, ...extraSearch, ...(detailMember ? [detailMember] : [])];
      const f = filterRef.current;
      combo = new AdvancedComboBox(host, {
        dataProvider: new ODataDataProvider(`/api/odata/${entitySet}`, { select: [...new Set(select)] }),
        displayMember,
        valueMember,
        searchFields: [displayMember, ...extraSearch],
        searchMode: "contains",
        pageSize,
        placeholder,
        label: f?.label ?? null,
        cache: { ttl: 30_000 },
        staticFilters: [
          ...fixed.map((c) => ({ member: c.member, value: c.value, tag: false })),
          ...(f?.value ? [{ member: f.member, value: f.value, tag: false }] : []),
        ],
        renderItem: detailMember
          ? (row, ctx) =>
              `<span class="flex flex-col"><span>${ctx.highlighted}</span><span class="text-xs opacity-60">${ctx.escapeHtml(row[detailMember])}</span></span>`
          : null,
      });
      comboRef.current = combo;

      // Tie the inner input to our <label htmlFor> and error text.
      combo.input.id = id;
      combo.input.removeAttribute("aria-label");
      combo.input.dir = "auto";
      applyA11y(combo.input, a11yRef.current.invalid, a11yRef.current.describedBy);
      combo.disabled = Boolean(disabledRef.current) || Boolean(f && !f.value && f.emptyMessage);

      if (excludeRef.current?.length) combo.setExcluded(valueMember, excludeRef.current);

      combo.addEventListener("change", (e) => {
        const detail = (e as CustomEvent<{ value: unknown; item: { row: Record<string, unknown> } | null }>).detail;
        const v = detail?.value;
        const next = v == null ? "" : String(v);
        if (clearOnSelectRef.current) {
          // Hand the pick over, then empty the box for the next one (the clear's own event is ignored).
          if (!next) return;
          onChangeRef.current(next, detail.item?.row ?? null);
          queueMicrotask(() => combo?.clear());
          return;
        }
        // Resolving the initial value also fires "change"; that is not a user edit.
        if (next === valueRef.current) return;
        valueRef.current = next;
        onChangeRef.current(next, detail?.item?.row ?? null);
      });

      if (valueRef.current) await combo.selectByValueAsync(valueRef.current);
    });

    return () => {
      disposed = true;
      combo?.destroy();
      comboRef.current = null;
      host.replaceChildren();
    };
  }, [entitySet, displayMember, detailMember, valueMember, whereKey, searchKey, pageSize, placeholder, id]);

  // Value set from outside (e.g. the form reset or loaded a record).
  useEffect(() => {
    const combo = comboRef.current;
    if (!combo) return;
    const current = combo.selectedValue == null ? "" : String(combo.selectedValue);
    if (value === current) return;
    if (value) combo.selectByValueAsync(value);
    else combo.clear();
  }, [value]);

  // Cascading filter (e.g. requirement list follows the selected project).
  const filterMember = filter?.member;
  const filterValue = filter?.value ?? null;
  useEffect(() => {
    const combo = comboRef.current;
    if (!combo || !filterMember) return;
    // A different parent invalidates the current selection (it may belong to the old parent).
    if (filterValue) combo.setFilter(filterMember, filterValue, { tag: false, keepSelection: false });
    else combo.setFilter(filterMember, null, { keepSelection: false });
    combo.disabled = Boolean(disabledRef.current) || Boolean(!filterValue && filterRef.current?.emptyMessage);
  }, [filterMember, filterValue]);

  useEffect(() => {
    const combo = comboRef.current;
    if (combo) combo.disabled = Boolean(disabled) || Boolean(filterRef.current && !filterRef.current.value && filterRef.current.emptyMessage);
  }, [disabled]);

  const excludeKey = (exclude ?? []).join(",");
  useEffect(() => {
    comboRef.current?.setExcluded(valueMember, excludeKey ? excludeKey.split(",") : []);
  }, [excludeKey, valueMember]);

  useEffect(() => {
    const input = comboRef.current?.input;
    if (input) applyA11y(input, invalid, describedBy);
  }, [invalid, describedBy]);

  return (
    <div className={invalid ? "acb-invalid" : undefined}>
      {/* Placeholder box with the same height until the library mounts. */}
      <div ref={hostRef} className="min-h-10" />
      {filter && !filter.value && filter.emptyMessage && <p className="mt-1 text-xs text-muted">{filter.emptyMessage}</p>}
    </div>
  );
}

function applyA11y(input: HTMLInputElement, invalid?: boolean, describedBy?: string) {
  input.setAttribute("aria-invalid", String(Boolean(invalid)));
  if (describedBy) input.setAttribute("aria-describedby", describedBy);
  else input.removeAttribute("aria-describedby");
}
