"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { buildParams, fetchOData, type ColumnFilter, type ODataQueryState, type SortDescriptor } from "./odata";

interface Result<Row> {
  key: string;
  rows: Row[];
  count: number;
  error: string | null;
}

/**
 * Server-side grid state over an OData v4 entity set: paging, multi-sort, column filters, search.
 * Every change produces a new request; stale responses are aborted.
 */
export function useODataGrid<Row>(url: string, initialPageSize = 20, initialSort: SortDescriptor[] = []) {
  const [state, setState] = useState<ODataQueryState>({
    page: 1,
    pageSize: initialPageSize,
    sort: initialSort,
    filters: [],
    search: "",
  });
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Result<Row>>({ key: "", rows: [], count: 0, error: null });

  const params = useMemo(
    () => buildParams(state, { top: state.pageSize, skip: (state.page - 1) * state.pageSize }),
    [state],
  );
  const key = `${url}?${params}#${reload}`;

  useEffect(() => {
    const ctrl = new AbortController();
    fetchOData<Row>(url, params, ctrl.signal)
      .then(({ rows, count }) => setResult({ key, rows, count, error: null }))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setResult((r) => ({ ...r, key, error: e.message }));
      });
    return () => ctrl.abort();
  }, [url, params, key]);

  const loading = result.key !== key;
  const pageCount = Math.max(1, Math.ceil(result.count / state.pageSize));

  const setPage = useCallback((p: number) => setState((s) => ({ ...s, page: Math.max(1, p) })), []);
  const setPageSize = useCallback((pageSize: number) => setState((s) => ({ ...s, pageSize, page: 1 })), []);
  const setSearch = useCallback((search: string) => setState((s) => (s.search === search ? s : { ...s, search, page: 1 })), []);

  /** Click: sort by this column only (asc → desc → none). Shift/Ctrl-click: add to multi-sort. */
  const toggleSort = useCallback((field: string, multi: boolean) => {
    setState((s) => {
      const current = s.sort.find((x) => x.field === field);
      const nextDir: SortDescriptor["direction"] | null = !current ? "asc" : current.direction === "asc" ? "desc" : null;
      const others = multi ? s.sort.filter((x) => x.field !== field) : [];
      const sort: SortDescriptor[] = nextDir
        ? multi && current
          ? s.sort.map((x) => (x.field === field ? { field, direction: nextDir } : x))
          : [...others, { field, direction: nextDir }]
        : others;
      return { ...s, sort, page: 1 };
    });
  }, []);

  const setFilter = useCallback((filter: ColumnFilter | null, field: string) => {
    setState((s) => ({
      ...s,
      page: 1,
      filters: [...s.filters.filter((f) => f.field !== field), ...(filter ? [filter] : [])],
    }));
  }, []);

  const clearFilters = useCallback(() => setState((s) => ({ ...s, filters: [], search: "", page: 1 })), []);
  const refresh = useCallback(() => setReload((n) => n + 1), []);

  return {
    state,
    rows: result.rows,
    count: result.count,
    error: result.error,
    loading,
    pageCount,
    setPage,
    setPageSize,
    setSearch,
    toggleSort,
    setFilter,
    clearFilters,
    refresh,
  };
}
