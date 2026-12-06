/** Type declarations for the vendored AdvancedComboBox library (advanced-combobox.js). */
export type SearchModeValue = "startsWith" | "contains" | "exact";

export interface PageRequest {
  pageIndex: number;
  pageSize: number;
  searchText: string;
  searchMode: SearchModeValue;
  searchFields: string[];
  sortMember: string;
  sortDescending: boolean;
  displayMember: string;
  valueMember: string;
  filters: { member: string; value: unknown; op?: "ne" }[];
}

export interface DataProvider {
  getPage(req: PageRequest, signal?: AbortSignal): Promise<{ items: Record<string, unknown>[]; totalCount: number }>;
  findByValue?(req: PageRequest, value: unknown, signal?: AbortSignal): Promise<Record<string, unknown> | null>;
}

export interface ComboOptions {
  dataProvider: DataProvider;
  displayMember?: string;
  valueMember?: string;
  searchFields?: string[] | null;
  searchMode?: SearchModeValue;
  sortMember?: string | null;
  pageSize?: number;
  searchDebounce?: number;
  placeholder?: string;
  name?: string | null;
  label?: string | null;
  staticFilters?: { member: string; value: unknown; op?: "ne"; label?: string; text?: string; tag?: boolean }[];
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
  cache?: boolean | { ttl?: number; maxEntries?: number; prefetchNext?: boolean };
  tagsPosition?: "popup" | "input" | "both";
  renderItem?: ((row: Record<string, unknown>, ctx: { display: string; highlighted: string; escapeHtml: (s: unknown) => string }) => string | Node) | null;
}

export declare class AdvancedComboBox extends EventTarget {
  constructor(host: string | HTMLElement, options: ComboOptions);
  readonly input: HTMLInputElement;
  readonly root: HTMLElement;
  readonly selectedValue: unknown;
  readonly selectedItem: { value: unknown; display: string; row: Record<string, unknown> } | null;
  disabled: boolean;
  selectByValueAsync(value: unknown): Promise<boolean>;
  clear(): void;
  open(): void;
  close(): void;
  setFilter(member: string, value: unknown, opts?: { label?: string | null; text?: string | null; tag?: boolean; keepSelection?: boolean }): void;
  removeFilter(member: string): void;
  /** Hide rows whose `member` is one of `values` (sent to the server as `member ne value`). */
  setExcluded(member: string, values: unknown[]): void;
  refreshData(): void;
  describeConfiguration(): unknown;
  destroy(): void;
}

export declare class ODataDataProvider implements DataProvider {
  constructor(url: string, options?: {
    getHeaders?: (() => Record<string, string> | Promise<Record<string, string>>) | null;
    fieldTypes?: Record<string, "string" | "number" | "boolean" | "guid" | "date">;
    select?: string | string[] | null;
    expand?: string | null;
    caseInsensitive?: boolean;
  });
  getPage: DataProvider["getPage"];
}

export declare class CachingDataProvider implements DataProvider {
  constructor(inner: DataProvider, options?: { ttl?: number; maxEntries?: number; maxRows?: number });
  static shared(key: string, factory: () => DataProvider, options?: { ttl?: number; maxEntries?: number }): CachingDataProvider;
  static clearAll(): void;
  getPage: DataProvider["getPage"];
}

export declare const SearchMode: { StartsWith: "startsWith"; Contains: "contains"; Exact: "exact" };
