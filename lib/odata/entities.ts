import "server-only";
import { db } from "@/lib/db";
import * as E from "@/lib/generated/prisma/enums";

const values = (e: Record<string, string>) => Object.values(e);

/**
 * OData entity sets exposed at /api/odata/<EntitySet>.
 *
 * Each set publishes a FLAT DTO (good for grids and reports). Every DTO field
 * maps to a Prisma path, e.g. clientName → client.name (to-many: see `many`). Only fields listed here
 * can be selected, filtered, sorted or searched — nothing else leaks out.
 *
 * Every set is tenant-scoped: the handler always ANDs `companyId = ctx.companyId`.
 */

export type FieldType = "string" | "number" | "date" | "boolean" | "enum";

export interface ODataField {
  /** Prisma path, e.g. ["client", "name"]. Defaults to [dtoName]. */
  path?: string[];
  type: FieldType;
  /** Included in `$search` (toolbar search). */
  searchable?: boolean;
  /** Allowed values for "enum" fields (contains / startswith / case-insensitive eq resolve to `in`). */
  values?: string[];
  /** Path is `_count.<relation>` — selectable only (not filterable / sortable). */
  count?: boolean;
  /**
   * To-many relation: `path` is read on each related row and the values are returned
   * joined with ", ". Filters match when ANY related row matches; not sortable.
   */
  many?: { relation: string; orderBy?: Record<string, unknown> };
}

interface Delegate {
  findMany(args: unknown): Promise<Record<string, unknown>[]>;
  count(args: unknown): Promise<number>;
}

export interface ODataEntitySet {
  /** Prisma model accessor. */
  delegate: () => Delegate;
  fields: Record<string, ODataField>;
  defaultOrderBy: string;
  /** Permission needed to read the set ("" = any signed-in member). */
  permission: string;
}

const d = (x: unknown) => x as Delegate;

const PROJECT_CLIENTS = { relation: "clients", orderBy: { client: { name: "asc" } } };
const MEMBER_ROLES = { relation: "roles", orderBy: { role: { name: "asc" } } };

export const entitySets = {
  Projects: {
    delegate: () => d(db.project),
    permission: "projects.read",
    defaultOrderBy: "code",
    fields: {
      id: { type: "string" },
      code: { type: "string", searchable: true },
      name: { type: "string", searchable: true },
      status: { type: "enum", values: values(E.ProjectStatus) },
      progress: { type: "number" },
      budget: { type: "number" },
      startDate: { type: "date" },
      endDate: { type: "date" },
      // A project can have several clients (ProjectClient).
      clientIds: { type: "string", path: ["clientId"], many: PROJECT_CLIENTS },
      clientNames: { type: "string", path: ["client", "name"], many: PROJECT_CLIENTS, searchable: true },
      taskCount: { type: "number", path: ["_count", "tasks"], count: true },
      requirementCount: { type: "number", path: ["_count", "requirements"], count: true },
      createdAt: { type: "date" },
    },
  },
  Tasks: {
    delegate: () => d(db.task),
    permission: "tasks.read",
    defaultOrderBy: "dueDate",
    fields: {
      id: { type: "string" },
      title: { type: "string", searchable: true },
      status: { type: "enum", values: values(E.TaskStatus) },
      priority: { type: "enum", values: values(E.Priority) },
      startDate: { type: "date" },
      dueDate: { type: "date" },
      completedAt: { type: "date" },
      projectId: { type: "string" },
      projectCode: { type: "string", path: ["project", "code"], searchable: true },
      projectName: { type: "string", path: ["project", "name"], searchable: true },
      createdAt: { type: "date" },
    },
  },
  Requirements: {
    delegate: () => d(db.requirement),
    permission: "requirements.read",
    defaultOrderBy: "code",
    fields: {
      id: { type: "string" },
      code: { type: "string", searchable: true },
      title: { type: "string", searchable: true },
      status: { type: "enum", values: values(E.RequirementStatus) },
      priority: { type: "enum", values: values(E.Priority) },
      projectId: { type: "string" },
      projectName: { type: "string", path: ["project", "name"], searchable: true },
      taskCount: { type: "number", path: ["_count", "tasks"], count: true },
      updatedAt: { type: "date" },
    },
  },
  Contracts: {
    delegate: () => d(db.contract),
    permission: "contracts.read",
    defaultOrderBy: "number",
    fields: {
      id: { type: "string" },
      number: { type: "string", searchable: true },
      title: { type: "string", searchable: true },
      status: { type: "enum", values: values(E.ContractStatus) },
      value: { type: "number" },
      currency: { type: "string" },
      startDate: { type: "date" },
      endDate: { type: "date" },
      signedAt: { type: "date" },
      clientName: { type: "string", path: ["client", "name"], searchable: true },
      projectName: { type: "string", path: ["project", "name"], searchable: true },
      contractType: { type: "string", path: ["contractType", "name"] },
    },
  },
  ContractTypes: {
    delegate: () => d(db.contractType),
    permission: "contracts.read",
    defaultOrderBy: "name",
    fields: {
      id: { type: "string" },
      name: { type: "string", searchable: true },
    },
  },
  Clients: {
    delegate: () => d(db.client),
    permission: "clients.read",
    defaultOrderBy: "name",
    fields: {
      id: { type: "string" },
      name: { type: "string", searchable: true },
      contactName: { type: "string", searchable: true },
      email: { type: "string", searchable: true },
      phone: { type: "string" },
      isActive: { type: "boolean" },
      // Clients of a project: $filter=projectIds eq '<id>'
      projectIds: { type: "string", path: ["projectId"], many: { relation: "projects" } },
      projectCount: { type: "number", path: ["_count", "projects"], count: true },
      createdAt: { type: "date" },
    },
  },
  CostRequests: {
    delegate: () => d(db.costRequest),
    permission: "costs.read",
    defaultOrderBy: "number desc",
    fields: {
      id: { type: "string" },
      number: { type: "string", searchable: true },
      title: { type: "string", searchable: true },
      type: { type: "enum", values: values(E.CostRequestType) },
      status: { type: "enum", values: values(E.CostRequestStatus) },
      priority: { type: "enum", values: values(E.Priority) },
      initiatedBy: { type: "enum", values: values(E.InitiatorSide) },
      currency: { type: "string" },
      estimatedCost: { type: "number" },
      approvedCost: { type: "number" },
      estimatedHours: { type: "number" },
      expectedDeliveryDate: { type: "date" },
      projectName: { type: "string", path: ["project", "name"], searchable: true },
      createdAt: { type: "date" },
    },
  },
  Tickets: {
    delegate: () => d(db.supportTicket),
    permission: "tickets.read",
    defaultOrderBy: "number desc",
    fields: {
      id: { type: "string" },
      number: { type: "string", searchable: true },
      subject: { type: "string", searchable: true },
      status: { type: "enum", values: values(E.TicketStatus) },
      priority: { type: "enum", values: values(E.Priority) },
      category: { type: "enum", values: values(E.TicketCategory) },
      source: { type: "string" },
      clientId: { type: "string" },
      clientName: { type: "string", path: ["client", "name"], searchable: true },
      projectId: { type: "string" },
      projectName: { type: "string", path: ["project", "name"], searchable: true },
      assigneeId: { type: "string" },
      assigneeName: { type: "string", path: ["assignee", "user", "name"], searchable: true },
      createdByName: { type: "string", path: ["createdBy", "name"] },
      commentCount: { type: "number", path: ["_count", "comments"], count: true },
      createdAt: { type: "date" },
      updatedAt: { type: "date" },
    },
  },
  /** Staff of the company — for "assignee" pickers (names only; any staff member may list them). */
  Staff: {
    delegate: () => d(db.companyMember),
    permission: "",
    defaultOrderBy: "name",
    fields: {
      id: { type: "string" },
      name: { type: "string", path: ["user", "name"], searchable: true },
      title: { type: "string", searchable: true },
      status: { type: "enum", values: values(E.MemberStatus) },
    },
  },
  /** Client-portal users (ClientAssignment + User). */
  ClientUsers: {
    delegate: () => d(db.clientAssignment),
    permission: "clients.manage",
    defaultOrderBy: "email",
    fields: {
      id: { type: "string" },
      name: { type: "string", path: ["user", "name"], searchable: true },
      email: { type: "string", path: ["invitedEmail"], searchable: true },
      username: { type: "string", path: ["user", "username"], searchable: true },
      clientId: { type: "string" },
      clientName: { type: "string", path: ["client", "name"], searchable: true },
      status: { type: "enum", values: values(E.ClientAssignmentStatus) },
      lastLoginAt: { type: "date", path: ["user", "lastLoginAt"] },
      invitedAt: { type: "date" },
    },
  },
  // ───────────── administration ─────────────
  Members: {
    delegate: () => d(db.companyMember),
    permission: "members.manage",
    defaultOrderBy: "name",
    fields: {
      id: { type: "string" },
      name: { type: "string", path: ["user", "name"], searchable: true },
      email: { type: "string", path: ["user", "email"], searchable: true },
      username: { type: "string", path: ["user", "username"], searchable: true },
      title: { type: "string", searchable: true },
      status: { type: "enum", values: values(E.MemberStatus) },
      roleIds: { type: "string", path: ["roleId"], many: MEMBER_ROLES },
      roleNames: { type: "string", path: ["role", "name"], many: MEMBER_ROLES, searchable: true },
      lastLoginAt: { type: "date", path: ["user", "lastLoginAt"] },
      joinedAt: { type: "date" },
    },
  },
  Roles: {
    delegate: () => d(db.role),
    // Role names are not sensitive; any member may list them (the user editor needs them).
    permission: "",
    defaultOrderBy: "name",
    fields: {
      id: { type: "string" },
      key: { type: "string", searchable: true },
      name: { type: "string", searchable: true },
      description: { type: "string", searchable: true },
      isSystem: { type: "boolean" },
      permissionCount: { type: "number", path: ["_count", "permissions"], count: true },
      memberCount: { type: "number", path: ["_count", "userRoles"], count: true },
      createdAt: { type: "date" },
    },
  },
  Currencies: {
    delegate: () => d(db.currency),
    // Needed by every contract / cost-request form.
    permission: "",
    defaultOrderBy: "code",
    fields: {
      id: { type: "string" },
      code: { type: "string", searchable: true },
      name: { type: "string", searchable: true },
      symbol: { type: "string" },
      decimalPlaces: { type: "number" },
      exchangeRate: { type: "number" },
      isDefault: { type: "boolean" },
      isActive: { type: "boolean" },
      updatedAt: { type: "date" },
    },
  },
} satisfies Record<string, ODataEntitySet>;

export type EntitySetName = keyof typeof entitySets;

export function getEntitySet(name: string): ODataEntitySet | undefined {
  // Case-insensitive lookup; Object.hasOwn guards against prototype keys.
  const key = Object.keys(entitySets).find((k) => k.toLowerCase() === name.toLowerCase());
  return key && Object.hasOwn(entitySets, key) ? (entitySets as Record<string, ODataEntitySet>)[key] : undefined;
}

export function canonicalName(name: string) {
  return Object.keys(entitySets).find((k) => k.toLowerCase() === name.toLowerCase()) ?? name;
}
