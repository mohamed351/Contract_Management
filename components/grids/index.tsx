"use client";
/**
 * Column presets for each OData entity set. Kept in a client module because column
 * templates are functions (they cannot be passed from Server Components).
 */
import { ArGrid, type ArGridColumn } from "@/components/grid/ArGrid";
import { StatusBadge, humanize } from "@/components/grid/StatusBadge";
import { forms } from "@/lib/crud/forms";
import * as E from "@/lib/generated/prisma/enums";

type Row = Record<string, unknown>;
const badge = (field: string) => {
  const BadgeCell = (r: Row) => <StatusBadge value={r[field] as string} />;
  return BadgeCell;
};
const enumCol = (field: string, headerText: string, values: Record<string, string>, width = 140): ArGridColumn<Row> => ({
  field, headerText, width, type: "enum", values: Object.values(values), template: badge(field),
});

function Progress({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-full rounded-full bg-surface-alt">
        <div className="h-1.5 rounded-full bg-accent" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
      </div>
      <span className="w-9 text-xs text-muted">{value}%</span>
    </div>
  );
}

export function ProjectsGrid() {
  return (
    <ArGrid<Row>
      entitySet="Projects"
      crud={forms.Projects}
      fileName="projects"
      columns={[
        { field: "code", headerText: "Code", width: 110 },
        { field: "name", headerText: "Project", minWidth: 200 },
        // Several clients per project, joined with ", " by the OData set (filterable, not sortable).
        { field: "clientNames", headerText: "Clients", width: 220, allowSorting: false },
        enumCol("status", "Status", E.ProjectStatus, 120),
        { field: "progress", headerText: "Progress", width: 150, type: "number", textAlign: "start", template: (r) => <Progress value={Number(r.progress ?? 0)} /> },
        { field: "budget", headerText: "Budget", width: 120, type: "number", format: "N0" },
        { field: "startDate", headerText: "Start", width: 120, type: "date" },
        { field: "endDate", headerText: "End", width: 120, type: "date" },
        { field: "taskCount", headerText: "Tasks", width: 90, type: "number", allowFiltering: false, allowSorting: false },
      ]}
    />
  );
}

export function TasksGrid() {
  return (
    <ArGrid<Row>
      entitySet="Tasks"
      crud={forms.Tasks}
      fileName="tasks"
      columns={[
        { field: "title", headerText: "Task", minWidth: 220 },
        { field: "projectName", headerText: "Project", width: 200 },
        enumCol("status", "Status", E.TaskStatus, 130),
        enumCol("priority", "Priority", E.Priority, 110),
        { field: "startDate", headerText: "Start", width: 120, type: "date" },
        { field: "dueDate", headerText: "Due", width: 120, type: "date" },
        { field: "completedAt", headerText: "Completed", width: 120, type: "date" },
      ]}
    />
  );
}

export function RequirementsGrid() {
  return (
    <ArGrid<Row>
      entitySet="Requirements"
      crud={forms.Requirements}
      fileName="requirements"
      columns={[
        { field: "code", headerText: "Code", width: 110 },
        { field: "title", headerText: "Requirement", minWidth: 240 },
        { field: "projectName", headerText: "Project", width: 200 },
        enumCol("status", "Status", E.RequirementStatus, 160),
        enumCol("priority", "Priority", E.Priority, 110),
        { field: "taskCount", headerText: "Tasks", width: 90, type: "number", allowFiltering: false, allowSorting: false },
        { field: "updatedAt", headerText: "Updated", width: 120, type: "date" },
      ]}
    />
  );
}

export function ContractsGrid() {
  return (
    <ArGrid<Row>
      entitySet="Contracts"
      crud={forms.Contracts}
      fileName="contracts"
      columns={[
        { field: "number", headerText: "Number", width: 130 },
        { field: "title", headerText: "Title", minWidth: 240 },
        { field: "clientName", headerText: "Client", width: 170 },
        { field: "contractType", headerText: "Type", width: 160 },
        enumCol("status", "Status", E.ContractStatus, 140),
        { field: "value", headerText: "Value", width: 120, type: "number", format: "N0" },
        { field: "currency", headerText: "Cur.", width: 80 },
        { field: "endDate", headerText: "Expires", width: 120, type: "date" },
      ]}
    />
  );
}

export function CostRequestsGrid() {
  return (
    <ArGrid<Row>
      entitySet="CostRequests"
      crud={forms.CostRequests}
      fileName="cost-requests"
      columns={[
        { field: "number", headerText: "Number", width: 110 },
        { field: "title", headerText: "Title", minWidth: 200 },
        { field: "projectName", headerText: "Project", width: 190 },
        { field: "type", headerText: "Type", width: 160, type: "enum", values: Object.values(E.CostRequestType), template: (r) => humanize(String(r.type ?? "")) },
        enumCol("status", "Status", E.CostRequestStatus, 150),
        { field: "initiatedBy", headerText: "Initiated by", width: 120, type: "enum", values: Object.values(E.InitiatorSide) },
        { field: "estimatedCost", headerText: "Estimated", width: 120, type: "number", format: "N0" },
        { field: "approvedCost", headerText: "Approved", width: 120, type: "number", format: "N0" },
        { field: "expectedDeliveryDate", headerText: "Delivery", width: 120, type: "date" },
      ]}
    />
  );
}

export function TicketsGrid() {
  return (
    <ArGrid<Row>
      entitySet="Tickets"
      crud={forms.Tickets}
      fileName="tickets"
      labelField="number"
      columns={[
        { field: "number", headerText: "Number", width: 110 },
        { field: "subject", headerText: "Subject", minWidth: 220 },
        { field: "clientName", headerText: "Client", width: 170 },
        { field: "projectName", headerText: "Project", width: 170 },
        enumCol("status", "Status", E.TicketStatus, 140),
        enumCol("priority", "Priority", E.Priority, 110),
        { field: "category", headerText: "Category", width: 140, type: "enum", values: Object.values(E.TicketCategory), template: (r) => humanize(String(r.category ?? "")) },
        { field: "assigneeName", headerText: "Assigned to", width: 160 },
        { field: "source", headerText: "From", width: 90, template: (r) => (r.source === "client" ? "Portal" : "Staff") },
        { field: "commentCount", headerText: "Replies", width: 90, type: "number", allowFiltering: false, allowSorting: false },
        { field: "updatedAt", headerText: "Updated", width: 130, type: "date" },
      ]}
    />
  );
}

export function ClientUsersGrid() {
  return (
    <ArGrid<Row>
      entitySet="ClientUsers"
      crud={forms.ClientUsers}
      fileName="portal-users"
      labelField="email"
      columns={[
        { field: "name", headerText: "Name", minWidth: 180 },
        { field: "email", headerText: "Email", width: 230 },
        { field: "username", headerText: "Username", width: 140 },
        { field: "clientName", headerText: "Client", width: 200 },
        enumCol("status", "Status", E.ClientAssignmentStatus, 120),
        { field: "lastLoginAt", headerText: "Last sign-in", width: 140, type: "date" },
      ]}
    />
  );
}

export function ClientsGrid() {
  return (
    <ArGrid<Row>
      entitySet="Clients"
      crud={forms.Clients}
      fileName="clients"
      columns={[
        { field: "name", headerText: "Client", minWidth: 200 },
        { field: "contactName", headerText: "Contact", width: 180 },
        { field: "email", headerText: "Email", width: 220 },
        { field: "phone", headerText: "Phone", width: 160 },
        { field: "isActive", headerText: "Active", width: 100, type: "boolean", displayAsCheckBox: true },
        { field: "projectCount", headerText: "Projects", width: 100, type: "number", allowFiltering: false, allowSorting: false },
      ]}
    />
  );
}

// ───────────── settings ─────────────

export function MembersGrid() {
  return (
    <ArGrid<Row>
      entitySet="Members"
      crud={forms.Members}
      fileName="users"
      columns={[
        { field: "name", headerText: "Name", minWidth: 180 },
        { field: "email", headerText: "Email", width: 230 },
        { field: "username", headerText: "Username", width: 140 },
        { field: "title", headerText: "Job title", width: 160 },
        { field: "roleNames", headerText: "Roles", width: 220, allowSorting: false },
        enumCol("status", "Status", E.MemberStatus, 120),
        { field: "lastLoginAt", headerText: "Last sign-in", width: 140, type: "date" },
      ]}
    />
  );
}

export function RolesGrid() {
  return (
    <ArGrid<Row>
      entitySet="Roles"
      crud={forms.Roles}
      fileName="roles"
      columns={[
        { field: "name", headerText: "Role", minWidth: 180 },
        { field: "key", headerText: "Key", width: 140 },
        { field: "description", headerText: "Description", minWidth: 220 },
        { field: "isSystem", headerText: "Built-in", width: 100, type: "boolean", displayAsCheckBox: true },
        { field: "permissionCount", headerText: "Permissions", width: 120, type: "number", allowFiltering: false, allowSorting: false },
        { field: "memberCount", headerText: "Users", width: 90, type: "number", allowFiltering: false, allowSorting: false },
      ]}
    />
  );
}

export function CurrenciesGrid() {
  return (
    <ArGrid<Row>
      entitySet="Currencies"
      crud={forms.Currencies}
      fileName="currencies"
      columns={[
        { field: "code", headerText: "Code", width: 100 },
        { field: "name", headerText: "Name", minWidth: 180 },
        { field: "symbol", headerText: "Symbol", width: 100 },
        { field: "exchangeRate", headerText: "Rate", width: 130, type: "number", format: "N4" },
        { field: "decimalPlaces", headerText: "Decimals", width: 100, type: "number" },
        { field: "isDefault", headerText: "Default", width: 100, type: "boolean", displayAsCheckBox: true },
        { field: "isActive", headerText: "Active", width: 100, type: "boolean", displayAsCheckBox: true },
      ]}
    />
  );
}
