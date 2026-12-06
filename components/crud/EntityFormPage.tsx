"use client";
import { ArrowLeft, CheckCircle2, Circle, Eye, EyeOff, Keyboard, Loader2, Save, ShieldAlert, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { LookupMultiSelect } from "@/components/combobox/LookupMultiSelect";
import { LookupSelect } from "@/components/combobox/LookupSelect";
import { StatusBadge, humanize } from "@/components/grid/StatusBadge";
import { useCan } from "@/components/shell/Permissions";
import { getFormDef, type FieldDef, type FormDef } from "@/lib/crud/forms";
import { ConfirmDeleteDialog } from "./ConfirmDeleteDialog";

type Value = string | boolean | string[];
type Values = Record<string, Value>;

const api = (form: FormDef, id?: string | null) => `/api/odata/${form.entitySet}${id ? `/${encodeURIComponent(id)}` : ""}`;

/** List URL with a one-time notice the grid shows after navigating back. */
export const listUrl = (form: FormDef, notice?: string) =>
  notice ? `${form.basePath}?notice=${encodeURIComponent(notice)}` : form.basePath;

function emptyValues(form: FormDef): Values {
  return Object.fromEntries(
    form.fields.map((f) => [
      f.name,
      f.kind === "boolean" ? Boolean(f.defaultValue) : f.kind === "lookupMany" || f.kind === "checklist" ? [] : f.defaultValue != null ? String(f.defaultValue) : "",
    ]),
  );
}

/** Create mode: ?field=value presets single-value fields (e.g. /client-users/new?clientId=…). */
function withPresets(form: FormDef, values: Values, params: URLSearchParams): Values {
  const out = { ...values };
  for (const f of form.fields) {
    const p = params.get(f.name);
    if (p == null || f.kind === "password" || f.kind === "lookupMany" || f.kind === "checklist" || f.kind === "boolean") continue;
    if (f.kind === "enum" && !f.options?.includes(p)) continue;
    out[f.name] = p.slice(0, 500);
  }
  return out;
}

function toValues(form: FormDef, record: Record<string, unknown>): Values {
  return Object.fromEntries(
    form.fields.map((f) => {
      const v = record[f.name];
      if (f.kind === "lookupMany" || f.kind === "checklist") return [f.name, Array.isArray(v) ? v.map(String) : []];
      if (f.kind === "password") return [f.name, ""];
      return [f.name, f.kind === "boolean" ? Boolean(v) : v == null ? "" : String(v)];
    }),
  );
}

/** Form values → request body (numbers as numbers, empty as null). */
function toBody(form: FormDef, values: Values, mode: "create" | "edit") {
  const body: Record<string, unknown> = {};
  for (const f of form.fields) {
    if (mode === "edit" && f.createOnly) continue;
    const v = values[f.name];
    if (f.kind === "boolean") body[f.name] = Boolean(v);
    else if (f.kind === "lookupMany" || f.kind === "checklist") body[f.name] = Array.isArray(v) ? v : [];
    else if (v === "" || v === undefined) body[f.name] = null;
    else if (f.kind === "integer" || f.kind === "decimal") body[f.name] = Number(v);
    else body[f.name] = v;
  }
  return body;
}

async function json(res: Response) {
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(body?.error?.message ?? `${res.status} ${res.statusText}`) as Error & { details?: Record<string, string> };
    err.details = body?.error?.details;
    throw err;
  }
  return body;
}

const isFilled = (f: FieldDef, v: Value | undefined) =>
  f.kind === "boolean" ? true : Array.isArray(v) ? v.length > 0 : v !== undefined && v !== "";

/**
 * Full-page create / edit form for an editable entity set.
 *   {basePath}/new        → create
 *   {basePath}/[id]/edit  → edit (id from the route)
 */
export function EntityFormPage({ entitySet }: { entitySet: string }) {
  const form = getFormDef(entitySet);
  if (!form) throw new Error(`No form definition for '${entitySet}'`);
  return <PermittedForm form={form} />;
}

/** Users without the form's permission get a message instead of a form the API would reject. */
function PermittedForm({ form }: { form: FormDef }) {
  if (!useCan(form.permission)) {
    return (
      <div className="card flex flex-col items-center gap-3 p-10 text-center">
        <ShieldAlert size={36} className="text-warning" />
        <p className="font-semibold text-heading">You can&apos;t change {form.plural.toLowerCase()}</p>
        <p className="text-sm text-muted">It needs the <code className="font-mono">{form.permission}</code> permission.</p>
        <Link href={form.basePath} className="btn-outline">Back to {form.plural.toLowerCase()}</Link>
      </div>
    );
  }
  return <EntityForm form={form} />;
}

function EntityForm({ form }: { form: FormDef }) {
  const router = useRouter();
  const { id } = useParams<{ id?: string }>();
  const mode = id ? "edit" : "create";
  const searchParams = useSearchParams();
  const formRef = useRef<HTMLFormElement>(null);
  const afterSave = useRef<"list" | "new">("list");

  const [values, setValues] = useState<Values>(() => (id ? emptyValues(form) : withPresets(form, emptyValues(form), searchParams)));
  const [recordLabel, setRecordLabel] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Remount the form (and its dropdowns) after "Save & create another".
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    if (!id) return;
    const ctrl = new AbortController();
    fetch(api(form, id), { signal: ctrl.signal })
      .then(json)
      .then((record) => {
        setValues(toValues(form, record));
        setRecordLabel(String(record[form.fields[0].name] ?? ""));
        setUpdatedAt(record.updatedAt ?? null);
        setLoading(false);
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        setLoadError(e.message);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [form, id]);

  // Warn before leaving with unsaved changes (reload / close tab).
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // Ctrl/⌘ + S saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        afterSave.current = "list";
        formRef.current?.requestSubmit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  const set = useCallback((name: string, v: Value) => {
    setDirty(true);
    setValues((s) => (s[name] === v ? s : { ...s, [name]: v }));
    setFieldErrors((errs) => {
      if (!(name in errs)) return errs;
      const next = { ...errs };
      delete next[name];
      return next;
    });
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setFieldErrors({});
    try {
      await fetch(api(form, id), {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toBody(form, values, mode)),
      }).then(json);
      setDirty(false);
      const message = `${form.title} ${id ? "updated" : "created"}`;
      if (!id && afterSave.current === "new") {
        setValues(emptyValues(form));
        setFormKey((k) => k + 1);
        setNotice(`${message} — ready for the next one`);
        setSaving(false);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      router.push(listUrl(form, message));
    } catch (err) {
      const ex = err as Error & { details?: Record<string, string> };
      setError(ex.message);
      setFieldErrors(ex.details ?? {});
      setSaving(false);
      requestAnimationFrame(() => {
        const first = document.querySelector<HTMLElement>("[aria-invalid=true]") ?? document.querySelector<HTMLElement>("#form-error");
        first?.focus();
        first?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    } finally {
      afterSave.current = "list";
    }
  };

  const fields = form.fields.filter((f) => !(mode === "edit" && f.createOnly));
  const sectionOf = (f: FieldDef) => f.section ?? form.sections[0].id;
  const sections = form.sections
    .map((s) => ({ ...s, fields: fields.filter((f) => sectionOf(f) === s.id) }))
    .filter((s) => s.fields.length);

  const required = fields.filter((f) => f.required);
  const requiredDone = required.filter((f) => isFilled(f, values[f.name])).length;
  const status = typeof values.status === "string" ? values.status : null;
  const heading = mode === "create" ? `New ${form.title.toLowerCase()}` : `Edit ${form.title.toLowerCase()}`;

  return (
    <div className="pb-4">
      <Link href={form.basePath} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium">
        <ArrowLeft size={16} className="rtl:rotate-180" /> {form.plural}
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="page-title" dir="auto">{heading}</h1>
            {status && <StatusBadge value={status} />}
          </div>
          <p className="mt-1 text-sm text-muted">
            {mode === "edit" ? (
              <>
                {recordLabel && <bdi className="font-semibold text-fg">{recordLabel}</bdi>}
                {updatedAt && <> · last updated {new Date(updatedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</>}
              </>
            ) : (
              <>Fields marked <span className="text-danger">*</span> are required.</>
            )}
          </p>
        </div>
        {mode === "edit" && !loadError && (
          <button type="button" onClick={() => setConfirmDelete(true)} disabled={loading} className="btn border border-danger text-danger hover:bg-danger/10">
            <Trash2 size={16} /> Delete
          </button>
        )}
      </div>

      {notice && (
        <p role="status" className="mb-4 flex items-center gap-2 rounded-lg bg-success/15 px-4 py-2 text-sm text-success">
          <CheckCircle2 size={16} /> {notice}
        </p>
      )}

      {loading ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-6">{[0, 1].map((i) => <div key={i} className="card h-56 animate-pulse" />)}</div>
          <div className="card hidden h-64 animate-pulse xl:block" />
        </div>
      ) : loadError ? (
        <div className="card space-y-3 p-6">
          <p role="alert" className="text-danger">{loadError}</p>
          <Link href={form.basePath} className="btn-outline">Back to {form.plural.toLowerCase()}</Link>
        </div>
      ) : (
        <form key={formKey} ref={formRef} onSubmit={submit} noValidate>
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
            {/* ── sections ── */}
            <div className="space-y-6">
              {error && (
                <p id="form-error" role="alert" tabIndex={-1} className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger outline-none">
                  {error}
                </p>
              )}
              {sections.map((s) => (
                <section key={s.id} id={`section-${s.id}`} aria-labelledby={`section-${s.id}-title`} className="card scroll-mt-24">
                  <header className="border-b border-line px-6 py-4">
                    <h2 id={`section-${s.id}-title`} className="font-bold text-heading">{s.title}</h2>
                    {s.description && <p className="mt-0.5 text-sm text-muted">{s.description}</p>}
                  </header>
                  <div className="grid gap-x-6 gap-y-5 p-6 md:grid-cols-2 2xl:grid-cols-3">
                    {s.fields.map((f) => (
                      <Field
                        key={f.name}
                        field={f}
                        mode={mode}
                        value={values[f.name]}
                        parentValue={f.lookup?.dependsOn ? String(values[f.lookup.dependsOn.field] ?? "") : undefined}
                        error={fieldErrors[f.name]}
                        onChange={set}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>

            {/* ── summary ── */}
            <aside className="hidden space-y-4 xl:sticky xl:top-20 xl:block">
              <div className="card p-5">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">Required fields</p>
                <p className="mt-1 text-2xl font-bold text-heading">
                  {requiredDone}<span className="text-base font-medium text-muted"> / {required.length}</span>
                </p>
                <div className="mt-2 h-1.5 rounded-full bg-surface-alt">
                  <div className="h-1.5 rounded-full bg-accent transition-all" style={{ width: `${required.length ? (requiredDone / required.length) * 100 : 100}%` }} />
                </div>
                <ul className="mt-4 space-y-1.5 text-sm">
                  {required.map((f) => (
                    <li key={f.name} className="flex items-center gap-2">
                      {isFilled(f, values[f.name]) ? <CheckCircle2 size={15} className="text-success" /> : <Circle size={15} className="text-muted" />}
                      <span className={fieldErrors[f.name] ? "text-danger" : "text-fg"}>{f.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {sections.length > 1 && (
                <nav className="card p-5" aria-label="Form sections">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Sections</p>
                  <ul className="space-y-1 text-sm">
                    {sections.map((s) => (
                      <li key={s.id}>
                        <a href={`#section-${s.id}`} className="block rounded-md px-2 py-1 hover:bg-surface-hover">
                          {s.title}
                          {s.fields.some((f) => fieldErrors[f.name]) && <span className="ms-2 text-xs text-danger">needs attention</span>}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
              <p className="flex items-center gap-2 px-1 text-xs text-muted">
                <Keyboard size={14} /> <kbd className="rounded border border-line px-1">Ctrl</kbd>+<kbd className="rounded border border-line px-1">S</kbd> to save
              </p>
            </aside>
          </div>

          {/* ── sticky action bar ── */}
          <div className="sticky bottom-0 z-10 -mx-6 mt-6 border-t border-line bg-surface/95 px-6 py-3 backdrop-blur">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-muted" aria-live="polite">
                {saving ? "Saving…" : dirty ? "Unsaved changes" : mode === "edit" ? "No changes" : ""}
              </span>
              <div className="flex flex-wrap gap-2">
                <Link href={form.basePath} className="btn-outline">Cancel</Link>
                {mode === "create" && (
                  <button type="submit" className="btn-outline" disabled={saving} onClick={() => (afterSave.current = "new")}>
                    Save &amp; create another
                  </button>
                )}
                <button type="submit" className="btn-primary" disabled={saving || (mode === "edit" && !dirty)} onClick={() => (afterSave.current = "list")}>
                  {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  {mode === "edit" ? "Save changes" : `Create ${form.title.toLowerCase()}`}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {confirmDelete && id && (
        <ConfirmDeleteDialog
          form={form}
          id={id}
          label={recordLabel || form.title}
          onClose={() => setConfirmDelete(false)}
          onDeleted={(msg) => {
            setDirty(false);
            router.push(listUrl(form, msg));
          }}
        />
      )}
    </div>
  );
}

function Field({ field: f, mode, value, parentValue, error, onChange }: {
  field: FieldDef;
  mode: "create" | "edit";
  value: Value;
  parentValue?: string;
  error?: string;
  onChange: (name: string, v: Value) => void;
}) {
  const id = `f-${f.name}`;
  const hint = mode === "edit" && f.editHint ? f.editHint : f.hint;
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [errId, hintId].filter(Boolean).join(" ") || undefined;
  const cls = `w-full rounded-lg border bg-surface px-3 py-2 text-sm text-fg outline-none transition-colors focus:border-accent focus:ring-3 focus:ring-accent/20 ${
    error ? "border-danger" : "border-line"
  }`;
  const common = { id, "aria-invalid": Boolean(error), "aria-describedby": describedBy };
  const change = (v: Value) => onChange(f.name, v);
  const v = String(value ?? "");

  if (f.kind === "boolean") {
    return (
      <div className={f.wide ? "col-span-full" : ""}>
        <span className="mb-1 block text-sm font-medium text-heading">{f.label}</span>
        <label className="inline-flex cursor-pointer items-center gap-3 py-1.5">
          <input type="checkbox" role="switch" checked={Boolean(value)} onChange={(e) => change(e.target.checked)} className="peer sr-only" {...common} />
          <span className="relative h-6 w-11 rounded-full bg-line transition-colors after:absolute after:start-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-all peer-checked:bg-accent peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-accent rtl:peer-checked:after:-translate-x-5" />
          <span className="text-sm text-fg">{value ? "Yes" : "No"}</span>
        </label>
        {hint && <p id={hintId} className="mt-1 text-xs text-muted">{hint}</p>}
      </div>
    );
  }

  if (f.kind === "checklist") {
    return <ChecklistField field={f} value={Array.isArray(value) ? value : []} onChange={change} error={error} hint={hint} />;
  }

  let control;
  if (f.kind === "textarea") {
    control = (
      <>
        <textarea rows={5} className={cls} value={v} maxLength={f.maxLength} onChange={(e) => change(e.target.value)} dir="auto" {...common} />
        {f.maxLength && <span className="mt-1 block text-end text-xs text-muted">{v.length.toLocaleString()} / {f.maxLength.toLocaleString()}</span>}
      </>
    );
  } else if (f.kind === "enum") {
    control = (
      <select className={cls} value={v} onChange={(e) => change(e.target.value)} {...common}>
        {!f.required && <option value="">—</option>}
        {f.options!.map((o) => <option key={o} value={o}>{f.optionLabels?.[o] ?? humanize(o)}</option>)}
      </select>
    );
  } else if (f.kind === "lookupMany") {
    const lk = f.lookup!;
    control = (
      <LookupMultiSelect
        id={id}
        entitySet={lk.entitySet}
        displayMember={lk.display}
        searchFields={lk.searchFields}
        detailMember={lk.detail}
        value={Array.isArray(value) ? value : []}
        onChange={change}
        max={f.maxLength}
        invalid={Boolean(error)}
        describedBy={describedBy}
        placeholder={`Search ${f.label.toLowerCase()} to add…`}
      />
    );
  } else if (f.kind === "lookup") {
    const lk = f.lookup!;
    control = (
      <LookupSelect
        id={id}
        entitySet={lk.entitySet}
        displayMember={lk.display}
        searchFields={lk.searchFields}
        detailMember={lk.detail}
        valueMember={lk.valueMember}
        where={lk.where}
        value={v}
        onChange={change}
        invalid={Boolean(error)}
        describedBy={describedBy}
        placeholder={`Search ${f.label.toLowerCase()}…`}
        filter={lk.dependsOn ? { member: lk.dependsOn.member, value: parentValue || null, label: f.label.toLowerCase(), emptyMessage: lk.dependsOn.emptyMessage } : undefined}
      />
    );
  } else if (f.kind === "password") {
    control = <PasswordInput className={cls} value={v} onChange={change} autoComplete={f.autoComplete} common={common} />;
  } else {
    const type = f.kind === "integer" || f.kind === "decimal" ? "number" : f.kind === "date" ? "date" : f.kind === "email" ? "email" : "text";
    const input = (
      <input
        type={type}
        className={`${cls} ${f.unit ? "pe-12" : ""}`}
        value={v}
        onChange={(e) => change(e.target.value)}
        min={f.min}
        max={f.max}
        step={f.kind === "decimal" ? "any" : f.kind === "integer" ? 1 : undefined}
        maxLength={f.maxLength}
        placeholder={f.placeholder}
        autoComplete={f.autoComplete}
        inputMode={f.kind === "decimal" ? "decimal" : f.kind === "integer" ? "numeric" : undefined}
        dir={type === "text" || type === "email" ? "auto" : undefined}
        {...common}
      />
    );
    control = f.unit ? (
      <div className="relative">
        {input}
        <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-xs font-semibold text-muted">{f.unit}</span>
      </div>
    ) : (
      input
    );
  }

  return (
    <div className={f.wide ? "col-span-full" : ""}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-heading">
        {f.label} {f.required && <span className="text-danger" aria-hidden>*</span>}
      </label>
      {control}
      {error ? (
        <p id={errId} className="mt-1 text-xs text-danger">{error}</p>
      ) : (
        hint && <p id={hintId} className="mt-1 text-xs text-muted">{hint}</p>
      )}
    </div>
  );
}

function PasswordInput({ className, value, onChange, autoComplete, common }: {
  className: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  common: Record<string, unknown>;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? "text" : "password"}
        className={`${className} pe-10`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete ?? "new-password"}
        dir="ltr"
        {...common}
      />
      <button
        type="button"
        onClick={() => setShow((x) => !x)}
        className="absolute inset-y-0 end-0 grid w-10 place-items-center text-muted hover:text-fg"
        aria-label={show ? "Hide password" : "Show password"}
      >
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

/** Grouped checkboxes (e.g. permissions) with "all" per group. */
function ChecklistField({ field: f, value, onChange, error, hint }: {
  field: FieldDef;
  value: string[];
  onChange: (v: string[]) => void;
  error?: string;
  hint?: string;
}) {
  const options = f.options ?? [];
  const groups = new Map<string, string[]>();
  for (const o of options) {
    const g = f.optionGroups?.[o] ?? "";
    groups.set(g, [...(groups.get(g) ?? []), o]);
  }
  const chosen = new Set(value);
  const toggle = (keys: string[], on: boolean) => {
    const next = new Set(chosen);
    for (const k of keys) {
      if (on) next.add(k);
      else next.delete(k);
    }
    onChange(options.filter((o) => next.has(o)));
  };
  const errId = error ? `f-${f.name}-err` : undefined;

  return (
    <fieldset className="col-span-full" aria-invalid={Boolean(error)} aria-describedby={errId}>
      <legend className="mb-2 flex w-full flex-wrap items-center justify-between gap-2 text-sm font-medium text-heading">
        <span>
          {f.label} <span className="font-normal text-muted">({value.length} of {options.length})</span>
        </span>
        <span className="flex gap-3 text-xs font-medium">
          <button type="button" className="text-link hover:underline" onClick={() => toggle(options as string[], true)}>Select all</button>
          <button type="button" className="text-link hover:underline" onClick={() => toggle(options as string[], false)}>Clear</button>
        </span>
      </legend>
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {[...groups].map(([group, keys]) => {
          const all = keys.every((k) => chosen.has(k));
          const some = !all && keys.some((k) => chosen.has(k));
          return (
            <div key={group} className="rounded-lg border border-line p-4">
              {group && (
                <label className="mb-2 flex cursor-pointer items-center gap-2 border-b border-line pb-2 text-sm font-semibold text-heading">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--color-accent)]"
                    checked={all}
                    ref={(el) => {
                      if (el) el.indeterminate = some;
                    }}
                    onChange={(e) => toggle(keys, e.target.checked)}
                  />
                  {group}
                </label>
              )}
              <div className="space-y-1.5">
                {keys.map((k) => (
                  <label key={k} className="flex cursor-pointer items-start gap-2 text-sm text-fg">
                    <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]" checked={chosen.has(k)} onChange={(e) => toggle([k], e.target.checked)} />
                    <span>
                      {f.optionLabels?.[k] ?? humanize(k)}
                      <span className="ms-1.5 font-mono text-[11px] text-muted">{k}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {error ? <p id={errId} className="mt-2 text-xs text-danger">{error}</p> : hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
    </fieldset>
  );
}
