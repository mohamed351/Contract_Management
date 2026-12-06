"use client";
import {
  AlertTriangle, ArrowDown, ArrowUp, Check, CheckCircle2, Download, Filter, FilterX, Loader2, Pencil, Plus, RefreshCw, Search, Trash2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ConfirmDeleteDialog } from "@/components/crud/ConfirmDeleteDialog";
import { useCan } from "@/components/shell/Permissions";
import type { FormDef } from "@/lib/crud/forms";
import { ColumnFilterMenu } from "./ColumnFilterMenu";
import { exportValue, formatValue } from "./format";
import { fetchAll, type ColumnType, type SortDescriptor } from "./odata";
import { Pager } from "./Pager";
import { useODataGrid } from "./useODataGrid";

export interface ArGridColumn<Row = Record<string, unknown>> {
  field: string;
  headerText: string;
  type?: ColumnType;
  width?: number;
  minWidth?: number;
  /** Numbers: "N0" | "N2" | "C2" | "P0". Dates: "date" (default) | "datetime". */
  format?: string;
  textAlign?: "start" | "end" | "center";
  allowFiltering?: boolean;
  allowSorting?: boolean;
  visible?: boolean;
  /** Allowed values for "enum" columns (shown as a dropdown in the filter menu). */
  values?: string[];
  displayAsCheckBox?: boolean;
  /** Custom cell renderer. */
  template?: (row: Row) => ReactNode;
}

export interface ArGridProps<Row> {
  /** OData entity set served by /api/odata/<entitySet>. */
  entitySet: string;
  columns: ArGridColumn<Row>[];
  /** Field used as the React key for rows (default "id"). */
  rowKey?: string;
  pageSize?: number;
  pageSizes?: number[];
  initialSort?: SortDescriptor[];
  allowExport?: boolean;
  fileName?: string;
  onRowClick?: (row: Row) => void;
  /**
   * Enables create / update / delete using this form definition (lib/crud/forms.ts):
   * "New" and "Edit" open {basePath}/new and {basePath}/{id}/edit; delete asks for confirmation here.
   * The server enforces permissions and tenant scope.
   */
  crud?: FormDef;
  allowAdd?: boolean;
  allowEdit?: boolean;
  allowDelete?: boolean;
  /** Column whose value names a row in the delete confirmation (default: first visible column). */
  labelField?: string;
}

const MIN_COL = 60;
const DEFAULT_COL = 150;

/**
 * Shared data grid over OData v4 (mirrors the Angular `ar-grid`).
 * Server-side paging, multi-column sorting (Shift+click), per-column filter menus, search,
 * column resizing, CSV export, light/dark and LTR/RTL via the theme tokens.
 */
export function ArGrid<Row extends Record<string, unknown> = Record<string, unknown>>({
  entitySet,
  columns,
  rowKey = "id",
  pageSize = 20,
  pageSizes = [10, 20, 50, 100],
  initialSort,
  allowExport = true,
  fileName,
  onRowClick,
  crud,
  allowAdd = true,
  allowEdit = true,
  allowDelete = true,
  labelField,
}: ArGridProps<Row>) {
  const url = `/api/odata/${entitySet}`;
  const grid = useODataGrid<Row>(url, pageSize, initialSort);
  const { state } = grid;
  const visible = columns.filter((c) => c.visible !== false);

  // ── create / update / delete ──
  // Write actions only for users with the form's permission (the API enforces it too).
  const canWrite = useCan(crud?.permission);
  const canAdd = Boolean(crud && allowAdd && canWrite);
  const canEdit = Boolean(crud && allowEdit && canWrite);
  const canDelete = Boolean(crud && allowDelete && canWrite);
  const hasActions = canEdit || canDelete;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const editUrl = (row: Row) => `${crud!.basePath}/${encodeURIComponent(String(row[rowKey]))}/edit`;
  const [deleting, setDeleting] = useState<{ id: string; label: string } | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  // Form pages navigate back with ?notice=… ("Project created").
  const urlNotice = searchParams.get("notice");
  const notice = localNotice ?? urlNotice;
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => {
      setLocalNotice(null);
      if (urlNotice) router.replace(pathname, { scroll: false });
    }, 3500);
    return () => clearTimeout(t);
  }, [notice, urlNotice, router, pathname]);
  const rowLabel = (row: Row) => {
    const field = labelField ?? visible.find((c) => c.field !== rowKey)?.field;
    return String((field && row[field]) ?? row[rowKey] ?? "");
  };
  const afterDelete = (message: string) => {
    setDeleting(null);
    setLocalNotice(message);
    grid.refresh();
  };
  const colCount = visible.length + (hasActions ? 1 : 0);

  // ── search (debounced) ──
  const [searchText, setSearchText] = useState("");
  const { setSearch } = grid;
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchText), 350);
    return () => clearTimeout(t);
  }, [searchText, setSearch]);

  // ── column widths (resizable) ──
  const [widths, setWidths] = useState<Record<string, number>>({});
  const widthOf = (c: ArGridColumn<Row>) => widths[c.field] ?? c.width;
  const tableMinWidth = visible.reduce((sum, c) => sum + (widthOf(c) ?? c.minWidth ?? DEFAULT_COL), 0);

  const startResize = (e: ReactPointerEvent<HTMLSpanElement>, field: string) => {
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget;
    const th = handle.parentElement as HTMLElement;
    const startX = e.clientX;
    const startW = th.getBoundingClientRect().width;
    const rtl = getComputedStyle(th).direction === "rtl";
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const delta = (ev.clientX - startX) * (rtl ? -1 : 1);
      setWidths((w) => ({ ...w, [field]: Math.max(MIN_COL, Math.round(startW + delta)) }));
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  };

  // ── filter menu ──
  const [filterFor, setFilterFor] = useState<{ field: string; anchor: HTMLElement } | null>(null);
  const filterCol = filterFor && visible.find((c) => c.field === filterFor.field);

  // ── export ──
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportCsv = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const rows = await fetchAll<Row>(url, state);
      const cols = visible.filter((c) => c.field !== rowKey);
      const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
      const lines = [
        cols.map((c) => esc(c.headerText)).join(","),
        ...rows.map((r) => cols.map((c) => esc(exportValue(r[c.field], c.type))).join(",")),
      ];
      // BOM so Excel opens UTF-8 (Arabic) correctly.
      const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${fileName ?? entitySet}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setExportError((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const hasFilters = state.filters.length > 0 || state.search !== "";
  const align = (c: ArGridColumn<Row>) =>
    ({ start: "text-start", end: "text-end", center: "text-center" })[c.textAlign ?? (c.type === "number" ? "end" : "start")];

  const firstLoad = grid.loading && grid.rows.length === 0 && !grid.error;

  return (
    <div className="card overflow-hidden">
      {/* ── toolbar ── */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        {canAdd && (
          <Link href={`${crud!.basePath}/new`} className="btn-accent px-3 py-1.5">
            <Plus size={16} /> New {crud!.title.toLowerCase()}
          </Link>
        )}
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            dir="auto"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search…"
            aria-label="Search"
            className="w-64 rounded-lg border border-line bg-surface py-1.5 pe-3 ps-9 text-sm text-fg outline-none focus:border-accent"
          />
        </div>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearchText("");
              grid.clearFilters();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted hover:bg-surface-hover hover:text-primary"
          >
            <FilterX size={16} /> Clear filters
          </button>
        )}
        {notice && (
          <span role="status" className="inline-flex items-center gap-1.5 text-sm text-success">
            <CheckCircle2 size={16} /> {notice}
          </span>
        )}
        <div className="ms-auto flex items-center gap-1">
          <button
            type="button"
            onClick={grid.refresh}
            className="rounded-lg p-2 text-muted hover:bg-surface-hover hover:text-primary"
            aria-label="Refresh"
            title="Refresh"
          >
            <RefreshCw size={16} className={grid.loading ? "animate-spin" : ""} />
          </button>
          {allowExport && (
            <button
              type="button"
              onClick={exportCsv}
              disabled={exporting || grid.count === 0}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-fg hover:bg-surface-hover hover:text-primary disabled:opacity-40"
              title="Export all matching rows to CSV (opens in Excel)"
            >
              {exporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Export
            </button>
          )}
        </div>
      </div>

      {(grid.error || exportError) && (
        <p className="flex items-center gap-2 border-b border-line bg-danger/10 px-4 py-2 text-sm text-danger" role="alert">
          <AlertTriangle size={16} /> {grid.error ?? exportError}
        </p>
      )}

      {/* ── table ── */}
      <div className="relative overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-sm" style={{ minWidth: tableMinWidth }}>
          <colgroup>
            {visible.map((c) => (
              <col key={c.field} style={{ width: widthOf(c), minWidth: c.minWidth }} />
            ))}
            {hasActions && <col style={{ width: 96 }} />}
          </colgroup>
          <thead className="bg-surface-alt">
            <tr>
              {visible.map((c) => {
                const sortIdx = state.sort.findIndex((s) => s.field === c.field);
                const sort = state.sort[sortIdx];
                const filtered = state.filters.some((f) => f.field === c.field);
                const sortable = c.allowSorting !== false;
                const filterable = c.allowFiltering !== false;
                return (
                  <th
                    key={c.field}
                    scope="col"
                    aria-sort={sort ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}
                    className={`group relative select-none border-b border-line px-3 py-2.5 font-bold text-heading ${align(c)}`}
                  >
                    <div className={`flex items-center gap-1 ${c.textAlign === "end" || (!c.textAlign && c.type === "number") ? "flex-row-reverse" : ""}`}>
                      {sortable ? (
                        <button
                          type="button"
                          onClick={(e) => grid.toggleSort(c.field, e.shiftKey || e.ctrlKey || e.metaKey)}
                          className="flex min-w-0 items-center gap-1 hover:text-hover"
                          title="Sort (Shift+click to sort by several columns)"
                        >
                          <span className="truncate" dir="auto">{c.headerText}</span>
                          {sort &&
                            (sort.direction === "asc" ? <ArrowUp size={14} className="shrink-0 text-accent" /> : <ArrowDown size={14} className="shrink-0 text-accent" />)}
                          {sort && state.sort.length > 1 && <sup className="text-[10px] text-accent">{sortIdx + 1}</sup>}
                        </button>
                      ) : (
                        <span className="truncate" dir="auto">{c.headerText}</span>
                      )}
                      {filterable && (
                        <button
                          type="button"
                          onClick={(e) => {
                            const anchor = e.currentTarget.closest("th") as HTMLElement;
                            setFilterFor((f) => (f?.field === c.field ? null : { field: c.field, anchor }));
                          }}
                          className={`ms-auto shrink-0 rounded p-1 transition-opacity hover:bg-surface-hover ${
                            filtered ? "text-accent opacity-100" : "text-muted opacity-0 focus:opacity-100 group-hover:opacity-100"
                          }`}
                          aria-label={`Filter ${c.headerText}`}
                          aria-pressed={filtered}
                        >
                          <Filter size={14} fill={filtered ? "currentColor" : "none"} />
                        </button>
                      )}
                    </div>
                    <span
                      onPointerDown={(e) => startResize(e, c.field)}
                      className="absolute inset-y-0 end-0 w-1.5 cursor-col-resize hover:bg-accent/40"
                      aria-hidden
                    />
                  </th>
                );
              })}
              {hasActions && (
                <th scope="col" className="border-b border-line px-3 py-2.5 text-center font-bold text-heading">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {firstLoad
              ? Array.from({ length: Math.min(state.pageSize, 8) }, (_, i) => (
                  <tr key={i} className="border-b border-line">
                    {visible.map((c) => (
                      <td key={c.field} className="px-3 py-3">
                        <div className="h-3 animate-pulse rounded bg-surface-alt" />
                      </td>
                    ))}
                    {hasActions && <td />}
                  </tr>
                ))
              : grid.rows.map((row, i) => (
                  <tr
                    key={String(row[rowKey] ?? i)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onDoubleClick={canEdit ? () => router.push(editUrl(row)) : undefined}
                    className={`border-b border-line transition-colors hover:bg-surface-hover ${i % 2 ? "bg-surface-alt/60" : ""} ${
                      onRowClick ? "cursor-pointer" : ""
                    }`}
                  >
                    {visible.map((c) => (
                      <td key={c.field} className={`truncate px-3 py-2.5 text-fg ${align(c)}`}>
                        {c.template ? (
                          c.template(row)
                        ) : c.displayAsCheckBox ? (
                          row[c.field] ? <Check size={16} className="inline text-success" aria-label="Yes" /> : <span className="text-muted">—</span>
                        ) : (
                          // dir="auto" isolates LTR values (dates, numbers, English text) inside RTL pages.
                          <span dir="auto" className="block truncate">{formatValue(row[c.field], c.type, c.format)}</span>
                        )}
                      </td>
                    ))}
                    {hasActions && (
                      <td className="px-2 py-1.5 text-center" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex gap-1">
                          {canEdit && (
                            <Link
                              href={editUrl(row)}
                              className="inline-flex rounded-lg p-1.5 text-muted hover:bg-surface-hover hover:text-primary"
                              aria-label={`Edit ${rowLabel(row)}`}
                              title="Edit"
                            >
                              <Pencil size={15} />
                            </Link>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleting({ id: String(row[rowKey]), label: rowLabel(row) })}
                              className="rounded-lg p-1.5 text-muted hover:bg-danger/10 hover:text-danger"
                              aria-label={`Delete ${rowLabel(row)}`}
                              title="Delete"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
            {!grid.loading && !grid.error && grid.rows.length === 0 && (
              <tr>
                <td colSpan={colCount} className="px-3 py-10 text-center text-muted">
                  {hasFilters ? "No records match the current filters." : "No records to display."}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        {grid.loading && !firstLoad && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-surface/40">
            <Loader2 size={24} className="animate-spin text-accent" />
          </div>
        )}
      </div>

      <Pager
        page={state.page}
        pageCount={grid.pageCount}
        pageSize={state.pageSize}
        pageSizes={pageSizes}
        count={grid.count}
        onPage={grid.setPage}
        onPageSize={grid.setPageSize}
      />

      {filterFor && filterCol && (
        <ColumnFilterMenu
          key={filterCol.field}
          field={filterCol.field}
          headerText={filterCol.headerText}
          type={filterCol.type ?? "string"}
          values={filterCol.values}
          current={state.filters.find((f) => f.field === filterCol.field)}
          anchor={filterFor.anchor}
          onApply={(f) => {
            grid.setFilter(f, filterCol.field);
            setFilterFor(null);
          }}
          onClose={() => setFilterFor(null)}
        />
      )}

      {crud && deleting && (
        <ConfirmDeleteDialog form={crud} id={deleting.id} label={deleting.label} onClose={() => setDeleting(null)} onDeleted={afterDelete} />
      )}
    </div>
  );
}
