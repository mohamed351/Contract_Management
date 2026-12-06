/**
 * Permission catalogue — shared by the seed, the role editor (browser) and the server.
 * Keep free of server-only imports.
 *
 * A role grants a set of these keys. The system role with key "owner" implicitly has
 * every permission (including ones added later), so a company can never lock itself out.
 */
export const PERMISSIONS = [
  { key: "projects.read", group: "Projects", label: "View projects" },
  { key: "projects.manage", group: "Projects", label: "Create, edit and delete projects" },
  { key: "tasks.read", group: "Tasks", label: "View tasks" },
  { key: "tasks.manage", group: "Tasks", label: "Create, edit and delete tasks" },
  { key: "requirements.read", group: "Requirements", label: "View requirements" },
  { key: "requirements.manage", group: "Requirements", label: "Create, edit and delete requirements" },
  { key: "requirements.verify", group: "Requirements", label: "Verify requirements (client)" },
  { key: "contracts.read", group: "Contracts", label: "View contracts" },
  { key: "contracts.manage", group: "Contracts", label: "Create, edit and delete contracts" },
  { key: "contracts.approve", group: "Contracts", label: "Approve contracts" },
  { key: "costs.read", group: "Cost requests", label: "View cost requests" },
  { key: "costs.manage", group: "Cost requests", label: "Create, edit and delete cost requests" },
  { key: "costs.approve", group: "Cost requests", label: "Approve cost requests" },
  { key: "tickets.read", group: "Tickets", label: "View support tickets" },
  { key: "tickets.manage", group: "Tickets", label: "Handle tickets (reply, assign, change status)" },
  { key: "clients.read", group: "Clients", label: "View clients" },
  { key: "clients.manage", group: "Clients", label: "Create, edit and delete clients and their portal users" },
  { key: "reports.read", group: "Reports", label: "View reports" },
  { key: "reports.design", group: "Reports", label: "Design reports" },
  { key: "members.manage", group: "Administration", label: "Manage users" },
  { key: "roles.manage", group: "Administration", label: "Manage roles and permissions" },
  { key: "currencies.manage", group: "Administration", label: "Manage currencies and exchange rates" },
  { key: "companies.manage", group: "Administration", label: "Manage company settings" },
  { key: "integrations.manage", group: "Administration", label: "Manage integrations" },
  { key: "audit.read", group: "Administration", label: "View the audit log" },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const PERMISSION_KEYS: readonly string[] = PERMISSIONS.map((p) => p.key);
export const PERMISSION_LABELS: Record<string, string> = Object.fromEntries(PERMISSIONS.map((p) => [p.key, p.label]));
export const PERMISSION_GROUPS: Record<string, string> = Object.fromEntries(PERMISSIONS.map((p) => [p.key, p.group]));

/** Role key that implies every permission. */
export const OWNER_ROLE_KEY = "owner";
