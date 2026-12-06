/*!
 * AdvancedComboBox — searchable, paged, cascading combobox in plain JavaScript.
 * Web port of the WinForms AdvancedPagingComboBox:
 *   - only one page in memory (server-side paging, works with millions of rows)
 *   - debounced search that cancels the previous request (AbortController)
 *   - SearchMode: startsWith | contains | exact; numbers matched by equality
 *   - cascading parent/child combos (filter pushed to the data source)
 *   - selectByValue / selectByDisplayText resolve rows not on the current page
 *   - full keyboard support, ARIA combobox/listbox, works inside tables/scroll areas
 *
 * The only seam between UI and data is the provider:
 *   provider.getPage(request, signal)          -> { items: [...], totalCount }
 *   provider.findByValue(request, value, signal) (optional) -> row | null
 */
(function (global) {
  'use strict';

  const SearchMode = Object.freeze({ StartsWith: 'startsWith', Contains: 'contains', Exact: 'exact' });
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  let idCounter = 0;

  // ───────────────────────── helpers ─────────────────────────
  const lower = (s) => String(s ?? '').toLocaleLowerCase();
  const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function matchString(value, term, mode) {
    const v = lower(value), t = lower(term);
    if (mode === SearchMode.Contains) return v.includes(t);
    if (mode === SearchMode.Exact) return v === t;
    return v.startsWith(t);
  }

  function compareValues(a, b) {
    if (a == null) return b == null ? 0 : -1;
    if (b == null) return 1;
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    if (a instanceof Date && b instanceof Date) return a - b;
    return collator.compare(String(a), String(b));
  }

  function abortError() {
    return new DOMException('Aborted', 'AbortError');
  }

  function wait(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(abortError());
      if (!ms) return resolve();
      const id = setTimeout(resolve, ms);
      signal?.addEventListener('abort', () => { clearTimeout(id); reject(abortError()); }, { once: true });
    });
  }

  /** True when a row field matches the search term (non-strings only when the term parses). */
  function fieldMatches(v, term, mode) {
    if (v == null) return false;
    if (typeof v === 'string') return matchString(v, term, mode);
    if (typeof v === 'number') { const n = Number(term); return term !== '' && Number.isFinite(n) && v === n; }
    if (typeof v === 'boolean') return lower(term) === String(v);
    if (v instanceof Date) { const d = new Date(term); return !isNaN(d) && d.getTime() === v.getTime(); }
    return false;
  }

  // ───────────────────────── providers ─────────────────────────

  /** Array-backed provider: tests, demos, and isolating UI bugs from data bugs. */
  class InMemoryDataProvider {
    constructor(items, { simulatedDelayMs = 0 } = {}) {
      this.items = items || [];
      this.simulatedDelayMs = simulatedDelayMs;
      this._sortCache = new Map();
    }

    _sorted(member, desc) {
      if (!member) return this.items;
      const key = member + (desc ? ':d' : ':a');
      if (!this._sortCache.has(key)) {
        const dir = desc ? -1 : 1;
        this._sortCache.set(key, this.items.slice().sort((a, b) => compareValues(a[member], b[member]) * dir));
      }
      return this._sortCache.get(key);
    }

    async getPage(req, signal) {
      await wait(this.simulatedDelayMs, signal);
      let rows = this._sorted(req.sortMember, req.sortDescending);
      for (const f of req.filters) {
        rows = rows.filter((r) => (f.op === 'ne' ? r[f.member] != f.value : r[f.member] == f.value)); // eslint-disable-line eqeqeq
      }
      const term = (req.searchText || '').trim();
      if (term) rows = rows.filter((r) => req.searchFields.some((field) => fieldMatches(r[field], term, req.searchMode)));
      const start = req.pageIndex * req.pageSize;
      return { items: rows.slice(start, start + req.pageSize), totalCount: rows.length };
    }

    async findByValue(req, value, signal) {
      await wait(this.simulatedDelayMs, signal);
      return this.items.find((r) => r[req.valueMember] == value) ?? null; // eslint-disable-line eqeqeq
    }
  }

  /**
   * REST provider. Default query string:
   *   ?page=0&pageSize=25&search=jo&searchMode=startsWith&searchFields=name,code
   *    &sort=name&desc=false&filter.countryId=3
   * Expected response: { items: [...], totalCount: 1234 }
   * Override buildUrl / mapResponse to fit an existing API.
   */
  class RestDataProvider {
    constructor(url, { headers = {}, buildUrl = null, mapResponse = null, fetchOptions = {} } = {}) {
      this.url = url;
      this.headers = headers;
      this.buildUrl = buildUrl;
      this.mapResponse = mapResponse;
      this.fetchOptions = fetchOptions;
    }

    _defaultUrl(req) {
      const p = new URLSearchParams({
        page: req.pageIndex, pageSize: req.pageSize,
        search: req.searchText || '', searchMode: req.searchMode,
        searchFields: req.searchFields.join(','),
        sort: req.sortMember || '', desc: String(!!req.sortDescending),
      });
      for (const f of req.filters) p.append('filter.' + f.member, f.value);
      return this.url + (this.url.includes('?') ? '&' : '?') + p;
    }

    async getPage(req, signal) {
      const url = this.buildUrl ? this.buildUrl(req) : this._defaultUrl(req);
      const res = await fetch(url, { ...this.fetchOptions, headers: { Accept: 'application/json', ...this.headers }, signal });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText} — ${url}`);
      const json = await res.json();
      return this.mapResponse ? this.mapResponse(json) : { items: json.items ?? [], totalCount: json.totalCount ?? 0 };
    }
  }

  /**
   * OData v4 provider (ASP.NET Core OData, etc.).
   *   GET {url}?$top=25&$skip=0&$count=true&$orderby=Name&$filter=CountryId eq 3 and (contains(tolower(Name),'al'))
   * Reads { value: [...], '@odata.count': n }.
   * fieldTypes tells it how to write literals: { countryId: 'number', code: 'string', key: 'guid' }.
   * Without a type: JS numbers/booleans are written raw, numeric strings on members ending in "Id" as numbers,
   * everything else quoted.
   */
  class ODataDataProvider {
    constructor(url, { getHeaders = null, fieldTypes = {}, select = null, expand = null,
      caseInsensitive = true, fetchOptions = {} } = {}) {
      this.url = url;
      this.getHeaders = getHeaders;
      this.fieldTypes = fieldTypes;
      this.select = select;
      this.expand = expand;
      this.caseInsensitive = caseInsensitive;
      this.fetchOptions = fetchOptions;
    }

    _literal(value, member) {
      const type = this.fieldTypes[member];
      if (value === null || value === undefined) return 'null';
      if (type === 'number') return String(Number(value));
      if (type === 'boolean' || typeof value === 'boolean') return String(value === true || value === 'true');
      if (type === 'guid') return String(value);
      if (type === 'date' || value instanceof Date) return new Date(value).toISOString();
      if (type == null && typeof value === 'number') return String(value);
      if (type == null && /id$/i.test(member) && /^-?\d+$/.test(String(value))) return String(value);
      return `'${String(value).replace(/'/g, "''")}'`;
    }

    buildFilter(req) {
      const parts = req.filters.map((f) => `${f.member} ${f.op === 'ne' ? 'ne' : 'eq'} ${this._literal(f.value, f.member)}`);
      const term = (req.searchText || '').trim();
      if (term) {
        const ors = [];
        for (const field of req.searchFields) {
          const type = this.fieldTypes[field] || 'string';
          if (type === 'string') {
            const col = this.caseInsensitive ? `tolower(${field})` : field;
            const lit = `'${(this.caseInsensitive ? term.toLowerCase() : term).replace(/'/g, "''")}'`;
            if (req.searchMode === SearchMode.Contains) ors.push(`contains(${col},${lit})`);
            else if (req.searchMode === SearchMode.Exact) ors.push(`${col} eq ${lit}`);
            else ors.push(`startswith(${col},${lit})`);
          } else if (type === 'number' && Number.isFinite(Number(term))) {
            ors.push(`${field} eq ${Number(term)}`);   // numbers match only when the term parses
          }
        }
        parts.push(ors.length ? `(${ors.join(' or ')})` : 'false');
      }
      return parts.join(' and ');
    }

    buildUrl(req) {
      const q = [
        ['$top', req.pageSize], ['$skip', req.pageIndex * req.pageSize], ['$count', 'true'],
      ];
      if (req.sortMember) q.push(['$orderby', req.sortMember + (req.sortDescending ? ' desc' : '')]);
      const filter = this.buildFilter(req);
      if (filter) q.push(['$filter', filter]);
      if (this.select) q.push(['$select', [].concat(this.select).join(',')]);
      if (this.expand) q.push(['$expand', this.expand]);
      const qs = q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
      return this.url + (this.url.includes('?') ? '&' : '?') + qs;
    }

    async getPage(req, signal) {
      const url = this.buildUrl(req);
      const extra = this.getHeaders ? await this.getHeaders() : {};
      const res = await fetch(url, { ...this.fetchOptions, headers: { Accept: 'application/json', ...extra }, signal });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText} — ${url}`);
      const json = await res.json();
      const items = json.value ?? json.items ?? (Array.isArray(json) ? json : []);
      return { items, totalCount: json['@odata.count'] ?? json.totalCount ?? items.length };
    }
  }

  /**
   * Wraps any provider with an in-memory cache:
   *  - pages cached per request (page, size, search, filters, sort) for `ttl` ms, LRU-capped at `maxEntries`
   *  - identical requests in flight share one call (50 grid rows asking for the same port = 1 request)
   *  - every row seen is remembered by value, so selectByValue / edit-forms rarely hit the server
   *  - prefetch(req) warms the next page in the background
   * Share one instance between combos on the same source: CachingDataProvider.shared(key, () => provider).
   */
  class CachingDataProvider {
    constructor(inner, { ttl = 60000, maxEntries = 200, maxRows = 5000 } = {}) {
      this.inner = inner;
      this.ttl = ttl;
      this.maxEntries = maxEntries;
      this.maxRows = maxRows;
      this._pages = new Map();   // key → { promise, expires }
      this._rows = new Map();    // 'valueMember\u0000value' → { promise, expires }
      this.stats = { hits: 0, misses: 0 };
    }

    static shared(key, factory, options) {
      const reg = CachingDataProvider._registry;
      if (!reg.has(key)) reg.set(key, new CachingDataProvider(factory(), options));
      return reg.get(key);
    }
    /** Clear every shared cache (e.g. on logout or after a bulk import). */
    static clearAll() { for (const p of CachingDataProvider._registry.values()) p.clear(); }

    clear() { this._pages.clear(); this._rows.clear(); }

    _pageKey(req) {
      return JSON.stringify([
        req.pageIndex, req.pageSize, (req.searchText || '').trim(), req.searchMode, req.searchFields,
        req.sortMember, !!req.sortDescending,
        req.filters.map((f) => [f.member, f.op || 'eq', f.value]),
      ]);
    }
    _rowKey(member, value) { return member + '\u0000' + String(value); }

    _get(map, key) {
      const e = map.get(key);
      if (!e) return null;
      if (e.expires <= Date.now()) { map.delete(key); return null; }
      map.delete(key); map.set(key, e);          // LRU: move to the end
      return e;
    }
    _put(map, key, promise, max) {
      const entry = { promise, expires: Date.now() + this.ttl };
      map.set(key, entry);
      while (map.size > max) map.delete(map.keys().next().value);
      promise.catch(() => { if (map.get(key) === entry) map.delete(key); });  // never cache failures
      return entry;
    }

    /** Caller's signal only detaches the caller; the shared request still completes and fills the cache. */
    _detach(promise, signal) {
      if (!signal) return promise;
      if (signal.aborted) return Promise.reject(abortError());
      return new Promise((resolve, reject) => {
        const onAbort = () => reject(abortError());
        signal.addEventListener('abort', onAbort, { once: true });
        promise.then(
          (v) => { signal.removeEventListener('abort', onAbort); resolve(v); },
          (e) => { signal.removeEventListener('abort', onAbort); reject(e); });
      });
    }

    _remember(items, valueMember) {
      if (!valueMember) return;
      for (const row of items) {
        const v = row?.[valueMember];
        if (v != null) this._put(this._rows, this._rowKey(valueMember, v), Promise.resolve(row), this.maxRows);
      }
    }

    getPage(req, signal) {
      const key = this._pageKey(req);
      let entry = this._get(this._pages, key);
      if (entry) this.stats.hits++;
      else {
        this.stats.misses++;
        const p = this.inner.getPage(req).then((res) => { this._remember(res.items || [], req.valueMember); return res; });
        entry = this._put(this._pages, key, p, this.maxEntries);
      }
      return this._detach(entry.promise, signal);
    }

    findByValue(req, value, signal) {
      const key = this._rowKey(req.valueMember, value);
      let entry = this._get(this._rows, key);
      if (entry) this.stats.hits++;
      else {
        this.stats.misses++;
        const p = (this.inner.findByValue
          ? this.inner.findByValue(req, value)
          : this.inner.getPage({ ...req, pageIndex: 0, pageSize: 1, searchText: '',
              filters: [{ member: req.valueMember, value }] }).then((r) => r.items[0] ?? null))
          .then((row) => { if (row == null) throw Object.assign(new Error('not found'), { notFound: true }); return row; });
        entry = this._put(this._rows, key, p, this.maxRows);
      }
      return this._detach(entry.promise, signal).catch((e) => { if (e?.notFound) return null; throw e; });
    }

    prefetch(req) {
      if (this._get(this._pages, this._pageKey(req))) return;
      this.getPage(req).catch(() => {});
    }
  }
  CachingDataProvider._registry = new Map();

  // ───────────────────────── control ─────────────────────────

  const DEFAULTS = {
    dataProvider: null,
    cache: false,                // true | { ttl: 60000, maxEntries: 200, prefetchNext: true } — wraps the provider
                                 // (pass a CachingDataProvider yourself to share one cache between combos)
    displayMember: 'name',
    valueMember: 'id',
    searchFields: null,          // defaults to [displayMember]
    searchMode: SearchMode.StartsWith,
    sortMember: null,            // defaults to displayMember — index it on the server
    sortDescending: false,
    pageSize: 25,
    searchDebounce: 300,
    placeholder: 'Select…',
    name: null,                  // name of the hidden <input> for form posts
    label: null,                 // used in "Select {label} first" messages
    parent: null,                // another AdvancedComboBox
    parentFilterMember: null,    // FK on THIS combo's rows, e.g. 'countryId'
    parentEmptyBehavior: 'message', // 'message' | 'disable'
    parentEmptyMessage: null,
    syncParent: false,           // two-way cascade: list shows all rows while the parent is empty,
                                 // and picking a row selects its parent (city → country)
    parentTagLabel: null,        // optional prefix on the parent's tag, e.g. 'Country'
    tagsPosition: 'popup',       // where active-filter tags show: 'popup' (under the filter selects),
                                 // 'input' (inside the box) or 'both'
    staticFilters: [],           // [{ member, value }]
    clearable: true,
    disabled: false,
    className: '',               // extra class on wrapper AND popup (per-instance theming)
    renderItem: null,            // (row, ctx) => HTML string | Node
    // Filters shown INSIDE the dropdown:
    //   [{ member: 'city', label: 'City', options: ['Cairo', ...] | [{value, label}] | async () => [...],
    //      allLabel: 'All', value: '' }]
    popupFilters: [],
    searchFieldPicker: false,    // adds a "Search in: All / Name / City …" selector
    fieldLabels: {},             // { name: 'Name', id: 'Code' } for the picker
  };

  const normalizeOptions = (arr) => (arr || []).map((x) =>
    (x !== null && typeof x === 'object') ? { value: x.value, label: x.label ?? x.value } : { value: x, label: x });

  class AdvancedComboBox extends EventTarget {
    constructor(host, options = {}) {
      super();
      this.host = typeof host === 'string' ? document.querySelector(host) : host;
      if (!this.host) throw new Error('AdvancedComboBox: host element not found');
      this.options = { ...DEFAULTS, ...options };
      if (!this.options.dataProvider) throw new Error('AdvancedComboBox: dataProvider is required');
      const c = this.options.cache;
      this._prefetchNext = c ? (c.prefetchNext ?? true) : this.options.dataProvider instanceof CachingDataProvider;
      this.options.dataProvider = this._wrapProvider(this.options.dataProvider);
      this.staticFilters = [...this.options.staticFilters];

      this._id = 'acb-' + (++idCounter);
      this._selected = null;      // the selected row
      this._items = [];
      this._pageIndex = 0;
      this._total = 0;
      this._active = -1;
      this._isOpen = false;
      this._searchText = '';
      this._seq = 0;
      this._abort = null;
      this._debounceTimer = 0;
      this._disabled = false;

      this._build();
      this._bind();
      if (this.options.parent) this._attachParent(this.options.parent);
      this._applyParentState();
      this._renderTags();
      if (this.options.disabled) this.disabled = true;
    }

    // ───── public API ─────
    get selectedItem() {
      return this._selected ? { value: this._valueOf(this._selected), display: this._displayOf(this._selected), row: this._selected } : null;
    }
    get selectedValue() { return this._selected ? this._valueOf(this._selected) : null; }
    set selectedValue(v) { this.selectByValueAsync(v); }
    get selectedText() { return this._selected ? this._displayOf(this._selected) : ''; }
    get isOpen() { return this._isOpen; }

    get disabled() { return this._disabled; }
    set disabled(v) {
      this._disabled = !!v;
      this.input.disabled = this._disabled;
      this.toggleBtn.disabled = this._disabled;
      this.clearBtn.disabled = this._disabled;
      this.root.classList.toggle('acb--disabled', this._disabled);
      if (this._disabled) this.close();
    }

    /** Resolves the row (even if not on the loaded page) and selects it. Returns true if found. */
    async selectByValueAsync(value) {
      if (value == null || value === '') { this.clear(); return true; }
      const local = this._items.find((r) => this._valueOf(r) == value); // eslint-disable-line eqeqeq
      if (local) { this._select(local); return true; }
      try {
        const req = this._buildRequest(0, { pageSize: 1, searchText: '', filters: [] });
        const p = this.options.dataProvider;
        const row = p.findByValue
          ? await p.findByValue(req, value)
          : (await p.getPage({ ...req, filters: [{ member: this.options.valueMember, value }] })).items[0];
        if (row) { this._select(row); return true; }
        return false;
      } catch (err) { this._raiseError(err); return false; }
    }

    /** Selects by display text within the current filters (cascade + static). */
    async selectByDisplayTextAsync(text, exact = true) {
      if (!text) { this.clear(); return true; }
      try {
        const res = await this.options.dataProvider.getPage(this._buildRequest(0, {
          pageSize: 1, searchText: text, searchFields: [this.options.displayMember],
          searchMode: exact ? SearchMode.Exact : SearchMode.StartsWith,
        }));
        if (res.items[0]) { this._select(res.items[0]); return true; }
        return false;
      } catch (err) { this._raiseError(err); return false; }
    }
    selectByDisplayText(text, exact = true) { this.selectByDisplayTextAsync(text, exact); }

    /**
     * Filter this combo by a value coming from anywhere (a plain <select>, a route param, Angular state…).
     * e.g. city.setFilter('countryId', 3, { label: 'Country', text: 'Egypt' }). '' / null removes it.
     * Shown as a removable tag (pass { tag: false } to hide it). Clears the current selection.
     */
    setFilter(member, value, { label = null, text = null, tag = true, keepSelection = false } = {}) {
      this.staticFilters = this.staticFilters.filter((f) => f.member !== member || f.op === 'ne');
      if (value != null && value !== '') this.staticFilters.push({ member, value, label, text, tag });
      this._renderTags();
      this._searchText = '';
      if (!keepSelection) {
        this.input.value = '';
        if (this._selected) this._select(null);
      }
      if (this._isOpen) this._load(0);
    }

    /** Hide these values from the list (e.g. ids already used in other grid rows). */
    setExcluded(member, values) {
      this.staticFilters = this.staticFilters
        .filter((f) => !(f.op === 'ne' && f.member === member))
        .concat((values || []).map((value) => ({ member, value, op: 'ne', tag: false })));
      if (this._isOpen) this._load(0);
    }
    removeFilter(member) { this.setFilter(member, null); }

    /** Current values of the in-dropdown filters, e.g. { city: 'Cairo' }. */
    get popupFilterValues() { return { ...this._popupFilterValues }; }

    /** Sets one in-dropdown filter from code ('' or null = All). */
    setPopupFilter(member, value) {
      this._popupFilterValues[member] = value == null ? '' : String(value);
      this._syncFilterBar();
      this._afterFilterChange();
    }

    clearPopupFilters() {
      for (const k of Object.keys(this._popupFilterValues)) this._popupFilterValues[k] = '';
      this._searchFieldOverride = '';
      this._syncFilterBar();
      this._afterFilterChange();
    }

    clear() {
      this._searchText = '';
      this.input.value = '';
      if (this._selected) this._select(null);
      if (this._isOpen) this._load(0);
    }

    /** Clears selection and drops half-typed search text. */
    resetToPlaceholder() { this.clear(); this.close(); }

    /** Reloads from the source, bypassing the cache (e.g. after "Add New"). */
    refreshData() {
      this.clearCache();
      if (this._isOpen) this._load(this._pageIndex);
    }

    clearCache() { this.options.dataProvider.clear?.(); }

    /** Swap the data source at run time (cache option is applied again). */
    setDataProvider(provider) {
      this.options.dataProvider = this._wrapProvider(provider);
      if (this._isOpen) this._load(0);
    }

    _wrapProvider(p) {
      const c = this.options.cache;
      if (!c || p instanceof CachingDataProvider) return p;
      return new CachingDataProvider(p, typeof c === 'object' ? c : {});
    }

    open() {
      if (this._isOpen || this._disabled) return;
      this._isOpen = true;
      this.root.classList.add('acb--open');
      this.input.setAttribute('aria-expanded', 'true');
      document.body.appendChild(this.popup);
      this.popup.hidden = false;
      this._position();
      window.addEventListener('scroll', this._onReposition, true);
      window.addEventListener('resize', this._onReposition);
      this._loadLazyFilterOptions();
      this._load(0);
    }

    close() {
      if (!this._isOpen) return;
      this._isOpen = false;
      clearTimeout(this._debounceTimer);
      this._cancelInFlight();
      this.root.classList.remove('acb--open');
      this.input.setAttribute('aria-expanded', 'false');
      this.input.removeAttribute('aria-activedescendant');
      // If focus was on a filter <select>, hand it back to the input before the popup goes away.
      if (this.popup.contains(document.activeElement)) { this._skipSelect = true; this.input.focus(); }
      this.popup.hidden = true;
      this.popup.remove();
      window.removeEventListener('scroll', this._onReposition, true);
      window.removeEventListener('resize', this._onReposition);
      // Typed text that wasn't chosen goes back to the selection; an emptied box clears it.
      if (this.input.value.trim() === '' && this._selected) this._select(null);
      this.input.value = this.selectedText;
      this._searchText = '';
    }

    on(type, handler) { this.addEventListener(type, handler); return () => this.removeEventListener(type, handler); }

    describeConfiguration() {
      const o = this.options;
      return [
        `AdvancedComboBox #${this._id}`,
        `Provider        : ${o.dataProvider?.constructor?.name ?? '(none)'}`,
        `DisplayMember   : ${o.displayMember}`,
        `ValueMember     : ${o.valueMember}`,
        `SearchFields    : ${(o.searchFields || [o.displayMember]).join(', ')}`,
        `SearchMode      : ${o.searchMode}${o.searchMode === SearchMode.Exact ? '  ⚠ typing a partial word finds nothing' : ''}`,
        `Sort            : ${o.sortMember || o.displayMember}${o.sortDescending ? ' DESC' : ''}`,
        `PageSize        : ${o.pageSize}   Debounce: ${o.searchDebounce} ms`,
        `Parent          : ${o.parent ? (o.parent.options.label || o.parent._id) + ' via ' + o.parentFilterMember + (o.syncParent ? ' (two-way)' : '') : '(none)'}`,
        `Filters now     : ${JSON.stringify(this._currentFilters())}`,
        `Selected        : ${this._selected ? `${this.selectedValue} → "${this.selectedText}"` : '(none)'}`,
      ].join('\n');
    }

    destroy() {
      this.close();
      this._detachParent?.();
      document.removeEventListener('pointerdown', this._onDocPointerDown, true);
      this.root.remove();
    }

    // ───── internals: DOM ─────
    _build() {
      const o = this.options;
      const listId = this._id + '-list';
      this.root = document.createElement('div');
      this.root.className = ('acb ' + o.className).trim();
      this.root.innerHTML = `
        <div class="acb-control">
          <div class="acb-tags" hidden></div>
          <input class="acb-input" type="text" role="combobox" autocomplete="off" spellcheck="false"
                 aria-autocomplete="list" aria-expanded="false" aria-controls="${listId}"
                 placeholder="${escapeHtml(o.placeholder)}">
          <span class="acb-badge" hidden></span>
          <button type="button" class="acb-clear" aria-label="Clear selection" tabindex="-1">&times;</button>
          <button type="button" class="acb-toggle" aria-label="Show options" tabindex="-1">
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </div>
        <input type="hidden">`;
      this.input = this.root.querySelector('.acb-input');
      this.clearBtn = this.root.querySelector('.acb-clear');
      this.toggleBtn = this.root.querySelector('.acb-toggle');
      this.hidden = this.root.querySelector('input[type=hidden]');
      if (o.name) this.hidden.name = o.name;
      if (!o.clearable) this.clearBtn.remove();
      if (o.label) this.input.setAttribute('aria-label', o.label);

      this.popup = document.createElement('div');
      this.popup.className = ('acb-popup ' + o.className).trim();
      this.popup.hidden = true;
      this.popup.innerHTML = `
        <div class="acb-tagbar" hidden></div>
        <ul class="acb-list" role="listbox" id="${listId}"></ul>
        <div class="acb-status" role="status" aria-live="polite" hidden></div>
        <div class="acb-footer">
          <button type="button" class="acb-prev" aria-label="Previous page">&#8249;</button>
          <span class="acb-pageinfo"></span>
          <button type="button" class="acb-next" aria-label="Next page">&#8250;</button>
          <span class="acb-count"></span>
        </div>
        <div class="acb-spinner" aria-hidden="true"></div>`;
      this.list = this.popup.querySelector('.acb-list');
      this.status = this.popup.querySelector('.acb-status');
      this.prevBtn = this.popup.querySelector('.acb-prev');
      this.nextBtn = this.popup.querySelector('.acb-next');
      this.pageInfo = this.popup.querySelector('.acb-pageinfo');
      this.countEl = this.popup.querySelector('.acb-count');
      this.tagsEl = this.root.querySelector('.acb-tags');
      this.popupTags = this.popup.querySelector('.acb-tagbar');
      this.badge = this.root.querySelector('.acb-badge');

      this._buildFilterBar();
      this.host.appendChild(this.root);
    }

    _buildFilterBar() {
      const o = this.options;
      this._popupFilterValues = {};
      this._searchFieldOverride = '';
      this.filterBar = null;
      if (!o.popupFilters.length && !o.searchFieldPicker) return;

      const bar = document.createElement('div');
      bar.className = 'acb-filterbar';
      const makeSelect = (label, key, options) => {
        const wrap = document.createElement('label');
        wrap.className = 'acb-filter';
        wrap.innerHTML = `<span>${escapeHtml(label)}</span><select data-key="${escapeHtml(key)}"></select>`;
        if (options) this._fillSelect(wrap.querySelector('select'), options);
        return wrap;
      };

      if (o.searchFieldPicker) {
        const fields = o.searchFields?.length ? o.searchFields : [o.displayMember];
        bar.appendChild(makeSelect('Search in', '__search', [{ value: '', label: 'All fields' },
          ...fields.map((f) => ({ value: f, label: o.fieldLabels[f] || f }))]));
      }
      for (const f of o.popupFilters) {
        this._popupFilterValues[f.member] = f.value == null ? '' : String(f.value);
        const all = { value: '', label: f.allLabel || 'All' };
        const el = makeSelect(f.label || f.member, f.member,
          typeof f.options === 'function' ? [all] : [all, ...normalizeOptions(f.options)]);
        if (typeof f.options === 'function') el.querySelector('select').dataset.lazy = '1';
        bar.appendChild(el);
      }
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'acb-filter-reset';
      reset.textContent = 'Reset';
      reset.hidden = true;
      bar.appendChild(reset);

      bar.addEventListener('change', (e) => {
        const sel = e.target.closest('select');
        if (!sel) return;
        if (sel.dataset.key === '__search') this._searchFieldOverride = sel.value;
        else this._popupFilterValues[sel.dataset.key] = sel.value;
        this._afterFilterChange();
        this._skipSelect = true;
        this.input.focus();               // keep typing right away
      });
      reset.addEventListener('click', () => this.clearPopupFilters());
      bar.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); this._skipSelect = true; this.input.focus(); this.close(); }
      });

      this.popup.insertBefore(bar, this.popupTags);   // selects first, tags under them
      this.filterBar = bar;
      this._syncFilterBar();
    }

    _fillSelect(select, options) {
      const current = select.value;
      select.innerHTML = options.map((op) =>
        `<option value="${escapeHtml(op.value ?? '')}">${escapeHtml(op.label)}</option>`).join('');
      const key = select.dataset.key;
      select.value = key === '__search' ? this._searchFieldOverride : (this._popupFilterValues?.[key] ?? current);
    }

    async _loadLazyFilterOptions() {
      if (!this.filterBar) return;
      for (const f of this.options.popupFilters) {
        if (typeof f.options !== 'function') continue;
        const sel = this.filterBar.querySelector(`select[data-key="${CSS.escape(f.member)}"]`);
        if (!sel || sel.dataset.lazy !== '1') continue;
        sel.dataset.lazy = 'loading';
        try {
          const opts = normalizeOptions(await f.options());
          this._fillSelect(sel, [{ value: '', label: f.allLabel || 'All' }, ...opts]);
          sel.dataset.lazy = 'done';
        } catch (err) {
          sel.dataset.lazy = '1';           // try again next time it opens
          this._raiseError(err);
        }
      }
    }

    _syncFilterBar() {
      const active = Object.values(this._popupFilterValues).filter((v) => v !== '').length;
      if (this.filterBar) {
      for (const sel of this.filterBar.querySelectorAll('select')) {
        const key = sel.dataset.key;
        sel.value = key === '__search' ? this._searchFieldOverride : (this._popupFilterValues[key] ?? '');
        sel.classList.toggle('acb-filter--active', sel.value !== '');
      }
      this.filterBar.querySelector('.acb-filter-reset').hidden = active === 0 && !this._searchFieldOverride;
      }
      this._renderTags();
    }

    /** Active filters (parent, in-dropdown, setFilter) shown as removable tags inside the box. */
    _renderTags() {
      if (!this.tagsEl) return;
      const o = this.options;
      const tags = [];
      if (o.parent && o.parentFilterMember && o.parent.selectedValue != null) {
        tags.push({ kind: 'parent', member: o.parentFilterMember, label: o.parentTagLabel, text: o.parent.selectedText });
      }
      for (const f of o.popupFilters) {
        const v = this._popupFilterValues?.[f.member];
        if (v === '' || v == null) continue;
        const opt = this.filterBar?.querySelector(`select[data-key="${CSS.escape(f.member)}"]`)?.selectedOptions?.[0];
        tags.push({ kind: 'popup', member: f.member, label: f.label || f.member, text: opt?.textContent || v });
      }
      for (const f of this.staticFilters) {
        if (f.tag === false) continue;
        tags.push({ kind: 'static', member: f.member, label: f.label ?? f.member, text: String(f.text ?? f.value) });
      }
      const html = tags.map((t) => {
        const name = (t.label ? t.label + ': ' : '') + t.text;
        return `<span class="acb-tag" title="${escapeHtml(name)}">` +
          `<span class="acb-tag-text">${t.label ? `<b>${escapeHtml(t.label)}:</b> ` : ''}${escapeHtml(t.text)}</span>` +
          `<button type="button" class="acb-tag-x" tabindex="-1" data-kind="${t.kind}" data-member="${escapeHtml(t.member)}"` +
          ` aria-label="Remove filter ${escapeHtml(name)}">&times;</button></span>`;
      }).join('');

      const pos = o.tagsPosition;
      const inInput = pos === 'input' || pos === 'both';
      const inPopup = pos !== 'input';
      this.tagsEl.innerHTML = inInput ? html : '';
      this.tagsEl.hidden = !inInput || tags.length === 0;
      this.popupTags.innerHTML = inPopup ? html : '';
      this.popupTags.hidden = !inPopup || tags.length === 0;
      // Tags live in the dropdown → show a count in the closed box so the filter isn't invisible.
      this.badge.hidden = inInput || tags.length === 0;
      this.badge.textContent = `${tags.length} filter${tags.length === 1 ? '' : 's'}`;
      this.badge.title = tags.map((t) => (t.label ? t.label + ': ' : '') + t.text).join(', ');
      this.root.classList.toggle('acb--filtered', inInput && tags.length > 0);
      if (this._isOpen) this._position();
    }

    _afterFilterChange() {
      this._syncFilterBar();
      if (this._isOpen) this._load(0);
      this.dispatchEvent(new CustomEvent('filterchange', {
        detail: { filters: this.popupFilterValues, searchField: this._searchFieldOverride || null },
      }));
    }

    _bind() {
      this._onReposition = () => this._position();
      this._onDocPointerDown = (e) => {
        if (this._isOpen && !this.root.contains(e.target) && !this.popup.contains(e.target)) this.close();
      };
      document.addEventListener('pointerdown', this._onDocPointerDown, true);

      // Keep focus in the input while interacting with the popup (the web
      // equivalent of WS_EX_NOACTIVATE) — so blur never fires mid-click.
      // Filter <select>s are the exception: they must be able to take focus.
      this.popup.addEventListener('mousedown', (e) => {
        if (!e.target.closest('select, input, textarea')) e.preventDefault();
      });
      this.popup.addEventListener('pointerdown', () => {
        this._pointerInPopup = true;
        setTimeout(() => { this._pointerInPopup = false; }, 0);
      });
      this.popup.addEventListener('focusout', (e) => {
        const t = e.relatedTarget;
        if (this._pointerInPopup || (t && (this.popup.contains(t) || this.root.contains(t)))) return;
        this.close();
      });
      this.toggleBtn.addEventListener('mousedown', (e) => e.preventDefault());
      this.clearBtn.addEventListener('mousedown', (e) => e.preventDefault());

      this.toggleBtn.addEventListener('click', () => {
        this.input.focus();
        this._isOpen ? this.close() : this.open();
      });
      this.clearBtn.addEventListener('click', () => { this.clear(); this.input.focus(); });

      // Tag "×" removes that filter; clicking elsewhere on a tag just opens the list.
      const onTagClick = (e) => {
        if (this._disabled) return;
        const x = e.target.closest('.acb-tag-x');
        if (!x) { this.input.focus(); this.open(); return; }
        const { kind, member } = x.dataset;
        if (kind === 'parent') this.options.parent.clear();
        else if (kind === 'popup') this.setPopupFilter(member, '');
        else this.removeFilter(member);
        this.input.focus();
      };
      this.tagsEl.addEventListener('mousedown', (e) => e.preventDefault());
      this.tagsEl.addEventListener('click', onTagClick);
      this.popupTags.addEventListener('click', onTagClick);   // popup already keeps focus on mousedown
      this.badge.addEventListener('mousedown', (e) => e.preventDefault());
      this.badge.addEventListener('click', () => { if (!this._disabled) { this.input.focus(); this.open(); } });

      this.input.addEventListener('click', () => { if (!this._isOpen) this.open(); });
      this.input.addEventListener('focus', () => {
        if (this._skipSelect) { this._skipSelect = false; return; }
        this.input.select();
      });
      this.input.addEventListener('blur', (e) => {
        if (this._pointerInPopup || this.popup.contains(e.relatedTarget)) return; // moving into a filter
        this.close();
      });
      this.input.addEventListener('input', () => this._onType());
      this.input.addEventListener('keydown', (e) => this._onKey(e));

      this.list.addEventListener('click', (e) => {
        const li = e.target.closest('li[data-index]');
        if (li) this._commit(+li.dataset.index);
      });
      this.list.addEventListener('mousemove', (e) => {
        const li = e.target.closest('li[data-index]');
        if (li && +li.dataset.index !== this._active) this._setActive(+li.dataset.index, false);
      });
      this.prevBtn.addEventListener('click', () => this._goPage(this._pageIndex - 1));
      this.nextBtn.addEventListener('click', () => this._goPage(this._pageIndex + 1));
    }

    _position() {
      if (!this._isOpen) return;
      const r = this.root.querySelector('.acb-control').getBoundingClientRect();
      const p = this.popup.style;
      p.minWidth = r.width + 'px';
      p.maxWidth = Math.max(r.width, Math.min(480, window.innerWidth - 16)) + 'px';
      const h = this.popup.offsetHeight;
      const below = window.innerHeight - r.bottom;
      const flip = below < h + 8 && r.top > below;
      this.popup.classList.toggle('acb-popup--above', flip);
      p.top = (flip ? r.top - h - 4 : r.bottom + 4) + 'px';
      const left = Math.min(r.left, window.innerWidth - this.popup.offsetWidth - 8);
      p.left = Math.max(8, left) + 'px';
    }

    // ───── internals: data ─────
    _valueOf(row) { return row?.[this.options.valueMember]; }
    _displayOf(row) { return row == null ? '' : String(row[this.options.displayMember] ?? ''); }

    _currentFilters() {
      const f = [];
      const o = this.options;
      if (o.parent && o.parentFilterMember && o.parent.selectedValue != null) {
        f.push({ member: o.parentFilterMember, value: o.parent.selectedValue });
      }
      for (const [member, value] of Object.entries(this._popupFilterValues || {})) {
        if (value !== '' && value != null) f.push({ member, value });
      }
      return f.concat(this.staticFilters);
    }

    _buildRequest(pageIndex, overrides = {}) {
      const o = this.options;
      return {
        pageIndex,
        pageSize: o.pageSize,
        searchText: this._searchText,
        searchMode: o.searchMode,
        searchFields: this._searchFieldOverride ? [this._searchFieldOverride]
          : (o.searchFields?.length ? o.searchFields : [o.displayMember]),
        sortMember: o.sortMember || o.displayMember,
        sortDescending: !!o.sortDescending,
        displayMember: o.displayMember,
        valueMember: o.valueMember,
        filters: this._currentFilters(),
        ...overrides,
      };
    }

    _parentBlocked() {
      const o = this.options;
      return !!(o.parent && !o.syncParent && o.parent.selectedValue == null);
    }

    _cancelInFlight() {
      this._abort?.abort();
      this._abort = null;
      this._seq++;                         // any late response is now stale
      this.popup.classList.remove('acb-popup--loading');
    }

    async _load(pageIndex) {
      if (this._parentBlocked()) {
        this._items = []; this._total = 0; this._pageIndex = 0;
        const parentName = this.options.parent.options.label || 'the parent field';
        this._renderList();
        this._showStatus(this.options.parentEmptyMessage || `Select ${parentName} first`, 'info');
        return;
      }
      this._abort?.abort();
      const ctrl = new AbortController();
      this._abort = ctrl;
      const seq = ++this._seq;
      this.popup.classList.add('acb-popup--loading');
      if (!this._items.length) this._showStatus('Loading…', 'info');
      try {
        const res = await this.options.dataProvider.getPage(this._buildRequest(pageIndex), ctrl.signal);
        if (seq !== this._seq) return;    // superseded
        this._items = res.items || [];
        this._total = res.totalCount ?? this._items.length;
        this._pageIndex = pageIndex;
        const selIdx = this._selected ? this._items.findIndex((r) => this._valueOf(r) == this.selectedValue) : -1; // eslint-disable-line eqeqeq
        this._active = this._searchText ? (this._items.length ? 0 : -1) : selIdx;
        this._renderList();
        this._showStatus(this._items.length ? '' : (this._searchText ? `No matches for “${this._searchText}”` : 'No items'), 'info');
        // Warm the next page so PageDown / ArrowDown past the end is instant.
        const provider = this.options.dataProvider;
        if (this._prefetchNext && provider.prefetch && (pageIndex + 1) * this.options.pageSize < this._total) {
          provider.prefetch(this._buildRequest(pageIndex + 1));
        }
      } catch (err) {
        if (err?.name === 'AbortError' || seq !== this._seq) return;
        this._items = []; this._total = 0;
        this._renderList();
        if (this._raiseError(err)) this._showStatus('Could not load items. ' + (err?.message || ''), 'error');
      } finally {
        if (seq === this._seq) this.popup.classList.remove('acb-popup--loading');
        if (this._abort === ctrl) this._abort = null;
      }
    }

    /** Dispatches a cancelable 'dataerror' event. Returns true if the default UI should show it. */
    _raiseError(error) {
      const ev = new CustomEvent('dataerror', { detail: { error }, cancelable: true });
      return this.dispatchEvent(ev);
    }

    _goPage(index) {
      const pages = Math.max(1, Math.ceil(this._total / this.options.pageSize));
      if (index < 0 || index >= pages || index === this._pageIndex) return Promise.resolve();
      return this._load(index);
    }

    _onType() {
      this._searchText = this.input.value;
      if (!this._isOpen) { this.open(); return; }   // open() loads page 0 itself
      clearTimeout(this._debounceTimer);
      this._debounceTimer = setTimeout(() => this._load(0), this.options.searchDebounce);
    }

    _onKey(e) {
      const n = this._items.length;
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          if (!this._isOpen) { this.open(); break; }
          if (e.altKey) break;
          if (this._active < n - 1) this._setActive(this._active + 1);
          else this._goPage(this._pageIndex + 1).then(() => this._items.length && this._setActive(0));
          break;
        case 'ArrowUp':
          e.preventDefault();
          if (!this._isOpen) break;
          if (e.altKey) { this.close(); break; }
          if (this._active > 0) this._setActive(this._active - 1);
          else if (this._pageIndex > 0) this._goPage(this._pageIndex - 1).then(() => this._setActive(this._items.length - 1));
          break;
        case 'PageDown':
          if (this._isOpen) { e.preventDefault(); this._goPage(this._pageIndex + 1); }
          break;
        case 'PageUp':
          if (this._isOpen) { e.preventDefault(); this._goPage(this._pageIndex - 1); }
          break;
        case 'Enter':
          if (this._isOpen) {
            e.preventDefault();
            if (this._active >= 0) this._commit(this._active); else this.close();
          }
          break;
        case 'Escape':
          if (this._isOpen) { e.preventDefault(); this.input.value = this.selectedText; this.close(); }
          break;
        case 'Tab':
          if (this._isOpen) this.close();
          break;
      }
    }

    _commit(index) {
      const row = this._items[index];
      if (!row) return;
      this._select(row);
      this.close();
    }

    _select(row) {
      const prev = this._selected;
      const prevValue = this._valueOf(prev);
      this._selected = row;
      this.input.value = this._displayOf(row);
      this.hidden.value = row ? String(this._valueOf(row) ?? '') : '';
      this.root.classList.toggle('acb--has-value', !!row);
      const newValue = this._valueOf(row);
      if (prevValue !== newValue || (!prev) !== (!row)) {
        this.dispatchEvent(new CustomEvent('change', {
          detail: { item: this.selectedItem, value: newValue ?? null, previousValue: prevValue ?? null },
        }));
        if (row && this.options.syncParent) this._syncParentFrom(row);
      }
    }

    /** Two-way cascade: make the parent match the row just picked (city → its country). */
    async _syncParentFrom(row) {
      const o = this.options;
      if (!o.parent || !o.parentFilterMember) return;
      const fk = row[o.parentFilterMember];
      if (fk == null || o.parent.selectedValue == fk) return; // eslint-disable-line eqeqeq
      this._syncingParent = true;          // so the parent's change doesn't clear us
      try { await o.parent.selectByValueAsync(fk); } finally { this._syncingParent = false; }
    }

    // ───── internals: rendering ─────
    _highlight(text) {
      const term = this._searchText.trim();
      if (!term) return escapeHtml(text);
      const i = this.options.searchMode === SearchMode.Contains
        ? lower(text).indexOf(lower(term))
        : (lower(text).startsWith(lower(term)) ? 0 : -1);
      if (i < 0) return escapeHtml(text);
      return escapeHtml(text.slice(0, i)) + '<mark>' + escapeHtml(text.slice(i, i + term.length)) + '</mark>' + escapeHtml(text.slice(i + term.length));
    }

    _renderList() {
      const frag = document.createDocumentFragment();
      const selVal = this.selectedValue;
      this._items.forEach((row, i) => {
        const li = document.createElement('li');
        li.id = `${this._id}-opt-${i}`;
        li.dataset.index = i;
        li.setAttribute('role', 'option');
        const isSel = this._selected != null && this._valueOf(row) == selVal; // eslint-disable-line eqeqeq
        li.setAttribute('aria-selected', String(isSel));
        li.className = 'acb-option' + (isSel ? ' acb-option--selected' : '') + (i === this._active ? ' acb-option--active' : '');
        const display = this._displayOf(row);
        if (this.options.renderItem) {
          const out = this.options.renderItem(row, { display, highlighted: this._highlight(display), escapeHtml });
          if (out instanceof Node) li.appendChild(out); else li.innerHTML = out;
        } else {
          li.innerHTML = this._highlight(display);
        }
        frag.appendChild(li);
      });
      this.list.replaceChildren(frag);

      const pages = Math.max(1, Math.ceil(this._total / this.options.pageSize));
      this.pageInfo.textContent = `${(this._pageIndex + 1).toLocaleString()} / ${pages.toLocaleString()}`;
      this.countEl.textContent = `${this._total.toLocaleString()} record${this._total === 1 ? '' : 's'}`;
      this.prevBtn.disabled = this._pageIndex <= 0;
      this.nextBtn.disabled = this._pageIndex >= pages - 1;
      this.popup.querySelector('.acb-footer').hidden = this._total === 0;
      this._setActive(this._active, true);
      this._position();
    }

    _setActive(index, scroll = true) {
      const prev = this.list.querySelector('.acb-option--active');
      prev?.classList.remove('acb-option--active');
      this._active = index;
      const li = index >= 0 ? this.list.children[index] : null;
      if (li) {
        li.classList.add('acb-option--active');
        this.input.setAttribute('aria-activedescendant', li.id);
        if (scroll) li.scrollIntoView({ block: 'nearest' });
      } else {
        this.input.removeAttribute('aria-activedescendant');
      }
    }

    _showStatus(text, kind) {
      this.status.textContent = text;
      this.status.hidden = !text;
      this.status.className = 'acb-status' + (kind === 'error' ? ' acb-status--error' : '');
      this._position();
    }

    // ───── internals: cascade ─────
    _attachParent(parent) {
      // Parent changes → child clears → child's own 'change' clears its children.
      // The chain unwinds by itself; no registry needed.
      const handler = () => {
        if (this._syncingParent) {         // parent changed BECAUSE we picked a row: keep our selection
          this._renderTags();
          if (this._isOpen) this._load(0);
          return;
        }
        this._searchText = '';
        this.input.value = '';
        if (this._selected) this._select(null);
        this._applyParentState();
        this._renderTags();
        if (this._isOpen) this._load(0);
      };
      parent.addEventListener('change', handler);
      this._detachParent = () => parent.removeEventListener('change', handler);
    }

    _applyParentState() {
      const o = this.options;
      if (!o.parent || o.syncParent || o.parentEmptyBehavior !== 'disable') return;
      this.disabled = this._parentBlocked();
    }
  }

  AdvancedComboBox.SearchMode = SearchMode;
  AdvancedComboBox.InMemoryDataProvider = InMemoryDataProvider;
  AdvancedComboBox.RestDataProvider = RestDataProvider;
  AdvancedComboBox.ODataDataProvider = ODataDataProvider;
  AdvancedComboBox.CachingDataProvider = CachingDataProvider;
  global.CachingDataProvider = CachingDataProvider;

  global.AdvancedComboBox = AdvancedComboBox;
  global.InMemoryDataProvider = InMemoryDataProvider;
  global.RestDataProvider = RestDataProvider;
  global.ODataDataProvider = ODataDataProvider;
  if (typeof module === 'object' && module.exports) {
    module.exports = { AdvancedComboBox, InMemoryDataProvider, RestDataProvider, ODataDataProvider, CachingDataProvider, SearchMode };
  }
})(typeof window !== 'undefined' ? window : globalThis);
