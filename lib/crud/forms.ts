/**
 * Editable-entity definitions — shared by the browser (form rendering) and the server
 * (validation in lib/crud/server.ts). Keep this module free of server-only imports.
 *
 * A field listed here is the ONLY way data can be written through /api/odata/{Set}.
 * companyId, ids, timestamps and workflow-owned fields are set by the server.
 */
import { PERMISSION_GROUPS, PERMISSION_KEYS, PERMISSION_LABELS } from "@/lib/auth/permissions";
import * as E from "@/lib/generated/prisma/enums";

export type FieldKind =
  | "text" | "textarea" | "email" | "integer" | "decimal" | "date" | "boolean" | "enum" | "lookup"
  /** Several rows of another set (many-to-many); value is an array of ids. */
  | "lookupMany"
  /** Write-only secret: never returned by the server; empty on edit = keep. */
  | "password"
  /** Several of `options` (checkboxes, grouped by `optionGroups`); value is a string array. */
  | "checklist";

export interface LookupDef {
  /** OData entity set the value points at (checked server-side to belong to the same tenant). */
  entitySet: string;
  /** Field shown and searched in the paged dropdown. */
  display: string;
  /** Column stored in the form field (default "id"), e.g. "code" for currencies. Must be a column of the model. */
  valueMember?: string;
  /** Fixed conditions on the list, e.g. only active rows (also enforced on the server). Columns of the model. */
  where?: { member: string; value: string | number | boolean }[];
  /** Extra fields searched, e.g. ["code"]. */
  searchFields?: string[];
  /** Secondary text under each option. */
  detail?: string;
  /**
   * Cascade: only rows whose `member` equals the value of form field `field`
   * (e.g. requirements of the selected project). Also enforced on the server.
   */
  dependsOn?: { field: string; member: string; emptyMessage: string };
}

export interface FieldDef {
  name: string;
  label: string;
  kind: FieldKind;
  /** Id of the FormDef section the field is shown in (default: the first section). */
  section?: string;
  required?: boolean;
  /** Text: max characters. lookupMany: max items. */
  maxLength?: number;
  min?: number;
  max?: number;
  /** Allowed values for "enum". */
  options?: readonly string[];
  lookup?: LookupDef;
  defaultValue?: string | number | boolean;
  /** Spans the full width of its section. */
  wide?: boolean;
  /** Shown on create only (e.g. a code that should not change afterwards). */
  createOnly?: boolean;
  placeholder?: string;
  /** Help text under the field. */
  hint?: string;
  /** Help text on the edit page, when it differs (e.g. "leave empty to keep the password"). */
  editHint?: string;
  /** Server normalises text to this case before validating / saving. */
  case?: "upper" | "lower";
  /** Text must match (checked on the server; message = patternMessage). */
  pattern?: RegExp;
  patternMessage?: string;
  /** Display text per option ("enum" / "checklist"). */
  optionLabels?: Record<string, string>;
  /** Group heading per option ("checklist"). */
  optionGroups?: Record<string, string>;
  autoComplete?: string;
  /** Unit shown at the end of the input, e.g. "%", "days", "USD". */
  unit?: string;
}

export interface FormSection {
  id: string;
  title: string;
  description?: string;
}

export interface FormDef {
  entitySet: string;
  /** Singular display name, e.g. "Project". */
  title: string;
  /** Plural, for navigation ("Back to projects"). */
  plural: string;
  /** List page; the form pages live at {basePath}/new and {basePath}/{id}/edit. */
  basePath: string;
  /** Permission required to create / update / delete. */
  permission: string;
  sections: FormSection[];
  fields: FieldDef[];
  /** Extra warning shown in the delete confirmation. */
  deleteWarning?: string;
}

const text = (name: string, label: string, o: Partial<FieldDef> = {}): FieldDef => ({ name, label, kind: "text", maxLength: 200, ...o });
const date = (name: string, label: string, o: Partial<FieldDef> = {}): FieldDef => ({ name, label, kind: "date", ...o });
const textarea = (name: string, label: string, o: Partial<FieldDef> = {}): FieldDef =>
  ({ name, label, kind: "textarea", maxLength: 4000, wide: true, ...o });
const enumOf = (name: string, label: string, options: readonly string[], o: Partial<FieldDef> = {}): FieldDef =>
  ({ name, label, kind: "enum", options, required: true, defaultValue: options[0], ...o });
const lookup = (name: string, label: string, def: LookupDef, o: Partial<FieldDef> = {}): FieldDef =>
  ({ name, label, kind: "lookup", lookup: def, ...o });

const lookupMany = (name: string, label: string, def: LookupDef, o: Partial<FieldDef> = {}): FieldDef =>
  ({ name, label, kind: "lookupMany", lookup: def, maxLength: 50, wide: true, ...o });

/** Active currencies of the tenant; the form stores the code (e.g. "USD"). */
const CURRENCY_LOOKUP: LookupDef = {
  entitySet: "Currencies",
  display: "code",
  valueMember: "code",
  searchFields: ["name"],
  detail: "name",
  where: [{ member: "isActive", value: true }],
};
const ROLE_LOOKUP: LookupDef = { entitySet: "Roles", display: "name", searchFields: ["key"], detail: "description" };

const PROJECT_LOOKUP: LookupDef = { entitySet: "Projects", display: "name", searchFields: ["code"], detail: "code" };
const CLIENT_LOOKUP: LookupDef = { entitySet: "Clients", display: "name", searchFields: ["contactName"], detail: "contactName" };

/**
 * Requirement verification outcomes (Verified / Rejected / ChangeRequested) and client
 * quotation decisions (ClientApproved / ClientRejected) belong to the client workflows,
 * so the generic forms cannot set them.
 */
const REQUIREMENT_EDITABLE_STATUSES = ["Draft", "Approved", "InProgress", "Implemented", "UnderVerification"] as const;
const COST_EDITABLE_STATUSES = Object.values(E.CostRequestStatus).filter((s) => s !== "ClientApproved" && s !== "ClientRejected");

export const forms = {
  Projects: {
    entitySet: "Projects",
    title: "Project",
    plural: "Projects",
    basePath: "/projects",
    permission: "projects.manage",
    deleteWarning: "Its tasks, requirements and cost requests are deleted too.",
    sections: [
      { id: "general", title: "General", description: "How the project is identified and who it is for." },
      { id: "schedule", title: "Schedule & progress", description: "Planned dates and current completion." },
      { id: "finance", title: "Budget" },
      { id: "details", title: "Description" },
    ],
    fields: [
      text("code", "Code", { required: true, maxLength: 30, placeholder: "PRJ-011", hint: "Unique within your company." }),
      text("name", "Name", { required: true }),
      enumOf("status", "Status", Object.values(E.ProjectStatus)),
      lookupMany("clientIds", "Clients", CLIENT_LOOKUP, { hint: "A project can be delivered for several clients." }),
      date("startDate", "Start date", { section: "schedule" }),
      date("endDate", "End date", { section: "schedule" }),
      { name: "progress", label: "Progress", kind: "integer", min: 0, max: 100, defaultValue: 0, section: "schedule", unit: "%" },
      { name: "budget", label: "Budget", kind: "decimal", min: 0, section: "finance", unit: "USD" },
      textarea("description", "Description", { section: "details", label: "Description" }),
    ],
  },
  Tasks: {
    entitySet: "Tasks",
    title: "Task",
    plural: "Tasks",
    basePath: "/tasks",
    permission: "tasks.manage",
    sections: [
      { id: "general", title: "Task" },
      { id: "schedule", title: "Schedule", description: "Completion date is recorded automatically when the status becomes Completed." },
      { id: "details", title: "Description" },
    ],
    fields: [
      text("title", "Title", { required: true, wide: true }),
      lookup("projectId", "Project", PROJECT_LOOKUP, { required: true }),
      enumOf("status", "Status", Object.values(E.TaskStatus)),
      enumOf("priority", "Priority", Object.values(E.Priority), { defaultValue: "Medium" }),
      date("startDate", "Start date", { section: "schedule" }),
      date("dueDate", "Due date", { section: "schedule" }),
      textarea("description", "Description", { section: "details" }),
    ],
  },
  Requirements: {
    entitySet: "Requirements",
    title: "Requirement",
    plural: "Requirements",
    basePath: "/requirements",
    permission: "requirements.manage",
    sections: [
      { id: "general", title: "Requirement", description: "Verification by the client is recorded through the client portal." },
      { id: "details", title: "Details" },
    ],
    fields: [
      text("code", "Code", { required: true, maxLength: 30, placeholder: "REQ-0046" }),
      lookup("projectId", "Project", PROJECT_LOOKUP, { required: true }),
      text("title", "Title", { required: true, wide: true }),
      enumOf("status", "Status", REQUIREMENT_EDITABLE_STATUSES),
      enumOf("priority", "Priority", Object.values(E.Priority), { defaultValue: "Medium" }),
      textarea("description", "Description", { section: "details" }),
      textarea("acceptanceCriteria", "Acceptance criteria", {
        section: "details",
        hint: "What the client will check before verifying, e.g. Given / When / Then.",
      }),
    ],
  },
  Contracts: {
    entitySet: "Contracts",
    title: "Contract",
    plural: "Contracts",
    basePath: "/contracts",
    permission: "contracts.manage",
    sections: [
      { id: "general", title: "Contract" },
      { id: "parties", title: "Client & project" },
      { id: "value", title: "Value" },
      { id: "term", title: "Term & signature", description: "A renewal reminder is raised the given number of days before the end date." },
    ],
    fields: [
      text("number", "Number", { required: true, maxLength: 40, placeholder: "CT-2026-011" }),
      text("title", "Title", { required: true }),
      lookup("contractTypeId", "Type", { entitySet: "ContractTypes", display: "name" }),
      enumOf("status", "Status", Object.values(E.ContractStatus)),
      lookup("clientId", "Client", CLIENT_LOOKUP, { section: "parties" }),
      lookup("projectId", "Project", PROJECT_LOOKUP, { section: "parties" }),
      { name: "value", label: "Contract value", kind: "decimal", min: 0, section: "value" },
      lookup("currency", "Currency", CURRENCY_LOOKUP, { section: "value", hint: "Empty = the company's default currency." }),
      date("startDate", "Start date", { section: "term" }),
      date("endDate", "End date", { section: "term" }),
      { name: "renewalReminderDays", label: "Renewal reminder", kind: "integer", min: 0, max: 365, section: "term", unit: "days" },
      date("signedAt", "Signed on", { section: "term" }),
    ],
  },
  CostRequests: {
    entitySet: "CostRequests",
    title: "Cost request",
    plural: "Cost requests",
    basePath: "/cost-requests",
    permission: "costs.manage",
    sections: [
      { id: "general", title: "Request", description: "The request number is assigned automatically." },
      { id: "estimate", title: "Estimate", description: "Paid work starts only after the client approves the quotation." },
      { id: "details", title: "Details" },
    ],
    fields: [
      text("title", "Title", { required: true, wide: true }),
      lookup("projectId", "Project", PROJECT_LOOKUP, { required: true }),
      lookup("requirementId", "Related requirement", {
        entitySet: "Requirements",
        display: "title",
        searchFields: ["code"],
        detail: "code",
        dependsOn: { field: "projectId", member: "projectId", emptyMessage: "Select a project first." },
      }),
      enumOf("type", "Type", Object.values(E.CostRequestType)),
      enumOf("status", "Status", COST_EDITABLE_STATUSES),
      enumOf("priority", "Priority", Object.values(E.Priority), { defaultValue: "Medium" }),
      { name: "estimatedCost", label: "Estimated cost", kind: "decimal", min: 0, section: "estimate" },
      lookup("currency", "Currency", CURRENCY_LOOKUP, { section: "estimate", hint: "Empty = the company's default currency." }),
      { name: "estimatedHours", label: "Estimated hours", kind: "decimal", min: 0, section: "estimate", unit: "h" },
      date("expectedDeliveryDate", "Expected delivery", { section: "estimate" }),
      textarea("description", "Description", { section: "details" }),
      textarea("businessReason", "Business reason", { section: "details" }),
    ],
  },
  Clients: {
    entitySet: "Clients",
    title: "Client",
    plural: "Clients",
    basePath: "/clients",
    permission: "clients.manage",
    deleteWarning: "Projects and contracts of this client are kept but unlinked.",
    sections: [
      { id: "general", title: "Organisation" },
      { id: "contact", title: "Contact" },
      { id: "notes", title: "Notes" },
    ],
    fields: [
      text("name", "Name", { required: true }),
      { name: "isActive", label: "Active client", kind: "boolean", defaultValue: true, hint: "Inactive clients stay on record." },
      text("contactName", "Contact person", { section: "contact" }),
      { name: "email", label: "Email", kind: "email", maxLength: 200, section: "contact", placeholder: "name@company.com" },
      text("phone", "Phone", { maxLength: 40, section: "contact" }),
      textarea("notes", "Notes", { section: "notes" }),
    ],
  },
  Tickets: {
    entitySet: "Tickets",
    title: "Ticket",
    plural: "Tickets",
    basePath: "/tickets",
    permission: "tickets.manage",
    deleteWarning: "The conversation on the ticket is deleted too.",
    sections: [
      { id: "general", title: "Ticket", description: "The ticket number is assigned automatically. Clients see the ticket in their portal." },
      { id: "handling", title: "Handling", description: "Resolved and closed dates are recorded when the status changes." },
      { id: "details", title: "Description" },
    ],
    fields: [
      text("subject", "Subject", { required: true, wide: true }),
      lookup("clientId", "Client", { ...CLIENT_LOOKUP, where: [{ member: "isActive", value: true }] }, { required: true }),
      lookup("projectId", "Project", {
        ...PROJECT_LOOKUP,
        dependsOn: { field: "clientId", member: "clientIds", emptyMessage: "Select a client first." },
      }, { hint: "Optional. Only projects of the selected client." }),
      enumOf("category", "Category", Object.values(E.TicketCategory), { defaultValue: "Question" }),
      enumOf("priority", "Priority", Object.values(E.Priority), { defaultValue: "Medium" }),
      enumOf("status", "Status", Object.values(E.TicketStatus), { section: "handling" }),
      lookup("assigneeId", "Assigned to", {
        entitySet: "Staff",
        display: "name",
        searchFields: ["title"],
        detail: "title",
        where: [{ member: "status", value: "Active" }],
      }, { section: "handling" }),
      textarea("body", "Description", { section: "details", required: true, maxLength: 8000 }),
    ],
  },
  ClientUsers: {
    entitySet: "ClientUsers",
    title: "Portal user",
    plural: "Portal users",
    basePath: "/settings/client-users",
    permission: "clients.manage",
    deleteWarning: "They lose access to the client portal. Tickets they wrote are kept.",
    sections: [
      { id: "account", title: "Portal user", description: "A client contact who signs in to the client portal and sees only that client's projects, contracts and tickets." },
      { id: "signin", title: "Sign-in", description: "Username (or email) and password, or a Google account with the same email. Existing accounts keep their current password." },
    ],
    fields: [
      lookup("clientId", "Client", CLIENT_LOOKUP, { required: true, createOnly: true, hint: "Fixed after creation." }),
      text("name", "Full name", { required: true, autoComplete: "off" }),
      { name: "email", label: "Email", kind: "email", required: true, maxLength: 200, case: "lower", placeholder: "name@client.com", autoComplete: "off" },
      enumOf("status", "Status", Object.values(E.ClientAssignmentStatus), {
        defaultValue: "Active",
        hint: "Invited becomes Active at first sign-in. Revoked users cannot sign in.",
      }),
      text("username", "Username", {
        maxLength: 40,
        section: "signin",
        case: "lower",
        pattern: /^[a-z0-9._-]{3,40}$/,
        patternMessage: "3–40 characters: letters, numbers, dot, dash or underscore",
        autoComplete: "off",
        hint: "Optional. Letters, numbers, dot, dash, underscore.",
      }),
      {
        name: "password",
        label: "Password",
        kind: "password",
        section: "signin",
        maxLength: 200,
        autoComplete: "new-password",
        hint: "At least 8 characters with letters and numbers. Leave empty for Google-only sign-in.",
        editHint: "Leave empty to keep the current password. Setting one signs the user out everywhere.",
      },
    ],
  },
  // ───────────── administration ─────────────
  Members: {
    entitySet: "Members",
    title: "User",
    plural: "Users",
    basePath: "/settings/users",
    permission: "members.manage",
    deleteWarning: "They lose access to this company. Their account and history are kept.",
    sections: [
      { id: "account", title: "Account" },
      { id: "signin", title: "Sign-in", description: "Users sign in with their username (or email) and password, or with a Google account that uses the same email." },
      { id: "access", title: "Access", description: "What the user can see and do comes from their roles." },
    ],
    fields: [
      text("name", "Full name", { required: true, section: "account", autoComplete: "off" }),
      { name: "email", label: "Email", kind: "email", required: true, maxLength: 200, section: "account", case: "lower", placeholder: "name@company.com", hint: "Also used for Google sign-in." },
      text("title", "Job title", { maxLength: 100, section: "account" }),
      text("username", "Username", {
        maxLength: 40,
        section: "signin",
        case: "lower",
        pattern: /^[a-z0-9._-]{3,40}$/,
        patternMessage: "3–40 characters: letters, numbers, dot, dash or underscore",
        autoComplete: "off",
        hint: "Optional. Letters, numbers, dot, dash, underscore.",
      }),
      {
        name: "password",
        label: "Password",
        kind: "password",
        section: "signin",
        maxLength: 200,
        autoComplete: "new-password",
        hint: "At least 8 characters with letters and numbers. Leave empty for Google-only sign-in.",
        editHint: "Leave empty to keep the current password. Setting one signs the user out everywhere.",
      },
      enumOf("status", "Status", Object.values(E.MemberStatus), {
        section: "access",
        defaultValue: "Active",
        hint: "Invited becomes Active at first sign-in. Disabled users cannot sign in to this company.",
      }),
      lookupMany("roleIds", "Roles", ROLE_LOOKUP, { section: "access", maxLength: 20 }),
    ],
  },
  Roles: {
    entitySet: "Roles",
    title: "Role",
    plural: "Roles",
    basePath: "/settings/roles",
    permission: "roles.manage",
    deleteWarning: "Only roles that no user has can be deleted.",
    sections: [
      { id: "general", title: "Role" },
      { id: "permissions", title: "Permissions", description: "The Company Owner role always has every permission." },
    ],
    fields: [
      text("name", "Name", { required: true, maxLength: 80 }),
      text("key", "Key", {
        required: true,
        maxLength: 30,
        createOnly: true,
        case: "lower",
        pattern: /^[a-z][a-z0-9_-]{1,29}$/,
        patternMessage: "2–30 characters: lower-case letters, numbers, dash or underscore, starting with a letter",
        placeholder: "accountant",
        hint: "Fixed after creation.",
      }),
      textarea("description", "Description", { maxLength: 500 }),
      {
        name: "permissions",
        label: "Permissions",
        kind: "checklist",
        section: "permissions",
        wide: true,
        options: PERMISSION_KEYS,
        optionLabels: PERMISSION_LABELS,
        optionGroups: PERMISSION_GROUPS,
      },
    ],
  },
  Currencies: {
    entitySet: "Currencies",
    title: "Currency",
    plural: "Currencies",
    basePath: "/settings/currencies",
    permission: "currencies.manage",
    deleteWarning: "Currencies used by contracts or cost requests cannot be deleted — deactivate them instead.",
    sections: [
      { id: "general", title: "Currency" },
      { id: "rate", title: "Exchange rate", description: "How many units of this currency equal 1 unit of the default currency." },
    ],
    fields: [
      text("code", "Code", {
        required: true,
        maxLength: 3,
        createOnly: true,
        case: "upper",
        pattern: /^[A-Z]{3}$/,
        patternMessage: "Three letters (ISO 4217), e.g. USD",
        placeholder: "USD",
        hint: "ISO 4217 code. Fixed after creation.",
      }),
      text("name", "Name", { required: true, maxLength: 80, placeholder: "US Dollar" }),
      text("symbol", "Symbol", { maxLength: 8, placeholder: "$" }),
      { name: "decimalPlaces", label: "Decimal places", kind: "integer", min: 0, max: 4, defaultValue: 2, required: true },
      { name: "isActive", label: "Active", kind: "boolean", defaultValue: true, hint: "Only active currencies can be chosen on contracts and cost requests." },
      { name: "exchangeRate", label: "Exchange rate", kind: "decimal", min: 0.000001, max: 1_000_000_000, defaultValue: 1, required: true, section: "rate", hint: "The default currency is always 1." },
      { name: "isDefault", label: "Default currency", kind: "boolean", section: "rate", hint: "Making this the default sets its rate to 1. Other rates are not recalculated." },
    ],
  },
} satisfies Record<string, FormDef>;

export type EditableEntitySet = keyof typeof forms;

export function getFormDef(entitySet: string): FormDef | undefined {
  const key = Object.keys(forms).find((k) => k.toLowerCase() === entitySet.toLowerCase());
  return key ? (forms as Record<string, FormDef>)[key] : undefined;
}
