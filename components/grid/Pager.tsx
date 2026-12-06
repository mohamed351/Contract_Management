"use client";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

interface Props {
  page: number;
  pageCount: number;
  pageSize: number;
  pageSizes: number[];
  count: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}

function pageWindow(page: number, pageCount: number, size = 5): number[] {
  const start = Math.max(1, Math.min(page - Math.floor(size / 2), pageCount - size + 1));
  return Array.from({ length: Math.min(size, pageCount) }, (_, i) => start + i);
}

export function Pager({ page, pageCount, pageSize, pageSizes, count, onPage, onPageSize }: Props) {
  const from = count === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, count);
  const btn =
    "grid size-8 place-items-center rounded-lg text-sm text-fg transition-colors hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-40";
  // Chevrons point "backwards/forwards" in reading direction.
  const icon = "rtl:rotate-180";

  return (
    <nav className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-3 py-2" aria-label="Pagination">
      <div className="flex items-center gap-1">
        <button type="button" className={btn} onClick={() => onPage(1)} disabled={page <= 1} aria-label="First page">
          <ChevronsLeft size={16} className={icon} />
        </button>
        <button type="button" className={btn} onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page">
          <ChevronLeft size={16} className={icon} />
        </button>
        {pageWindow(page, pageCount).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPage(p)}
            aria-current={p === page ? "page" : undefined}
            className={`${btn} ${p === page ? "bg-primary font-bold text-white hover:bg-hover" : ""}`}
          >
            {p}
          </button>
        ))}
        <button type="button" className={btn} onClick={() => onPage(page + 1)} disabled={page >= pageCount} aria-label="Next page">
          <ChevronRight size={16} className={icon} />
        </button>
        <button type="button" className={btn} onClick={() => onPage(pageCount)} disabled={page >= pageCount} aria-label="Last page">
          <ChevronsRight size={16} className={icon} />
        </button>
        <select
          className="ms-2 rounded-lg border border-line bg-surface px-2 py-1 text-sm text-fg"
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value))}
          aria-label="Rows per page"
        >
          {pageSizes.map((s) => (
            <option key={s} value={s}>{s} / page</option>
          ))}
        </select>
      </div>
      <p className="text-sm text-muted">
        <bdi>
          {from}–{to} of {count.toLocaleString("en-US")}
        </bdi>
      </p>
    </nav>
  );
}
