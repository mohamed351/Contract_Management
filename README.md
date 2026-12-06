# ArabComputers Contracts — Contract & Project Management SaaS

Multi-tenant Next.js 16 (App Router, Cache Components) app. See the requirements document for scope.

## Stack

| Area | Choice |
|---|---|
| Web | Next.js 16 + TypeScript + Tailwind CSS v4 |
| Theme | ArabComputers Agency design system (`app/globals.css`) — light/dark, LTR/RTL |
| Data grids | Built-in `ArGrid` (`components/grid`) over **OData v4** — no third-party grid |
| Reports | [`react-my-report`](https://www.npmjs.com/package/react-my-report) designer + viewer over the same OData API |
| ORM | Prisma 7 — **SQLite** in development, **PostgreSQL** in production |

## Getting started

```bash
npm install                 # also runs `prisma generate`
cp .env.example .env        # SQLite by default
npx prisma migrate dev      # creates prisma/dev.db
npm run db:seed             # demo tenant "arabcomputers"
npm run dev
```

## Database: SQLite (dev) / PostgreSQL (prod)

Prisma needs a literal provider per schema file, so:

- `prisma/schema.prisma` — **source of truth** (SQLite). Edit only this file.
- `prisma/postgres/schema.prisma` — generated copy with `provider = "postgresql"` (`npm run db:schema:pg`; `npm run build` runs it automatically).
- `prisma.config.ts` picks the schema and migrations folder from `DB_PROVIDER`.
- `lib/db.ts` picks the driver adapter (`better-sqlite3` / `pg`) from `DB_PROVIDER`.
- Migration histories are separate: `prisma/migrations` (SQLite) and `prisma/postgres/migrations` (Postgres).

Production:

```bash
DB_PROVIDER=postgresql DATABASE_URL=postgresql://… npx prisma migrate dev --name init   # once, against a dev Postgres, to create prisma/postgres/migrations
DB_PROVIDER=postgresql DATABASE_URL=postgresql://… npm run db:deploy                     # on deploy
DB_PROVIDER=postgresql DATABASE_URL=postgresql://… npm run build
```

`npm run db:validate` validates both schemas.

## OData API

`GET /api/odata` — service document. `GET /api/odata/{EntitySet}` with `$filter`, `$orderby`, `$top`, `$skip`, `$count`, `$select`, `$search`.

Entity sets (`lib/odata/entities.ts`): `Projects`, `Tasks`, `Requirements`, `Contracts`, `CostRequests`, `Clients`. Each publishes a flat DTO whose fields map to Prisma paths (e.g. `clientName → client.name`); only listed fields can be read, filtered or sorted. Every query is ANDed with the caller's `companyId`. Responses over 1000 rows are paged with `@odata.nextLink`.

### ArGrid

`components/grid/ArGrid.tsx` — server-side paging, multi-column sort (Shift+click), per-column filter menus
(text / number / date / boolean / enum), debounced search, resizable columns, CSV export of all matching rows
(UTF-8 with BOM, opens in Excel), cell templates, light/dark and LTR/RTL.

```tsx
<ArGrid
  entitySet="Projects"
  columns={[
    { field: "code", headerText: "Code", width: 110 },
    { field: "status", headerText: "Status", type: "enum", values: Object.values(ProjectStatus) },
    { field: "budget", headerText: "Budget", type: "number", format: "N0" },
    { field: "endDate", headerText: "End", type: "date" },
  ]}
/>
```

Column presets per entity set live in `components/grids/index.tsx` (a client module, because templates are functions).

## Create / update / delete

| Method | URL | |
|---|---|---|
| `POST` | `/api/odata/{Set}` | create |
| `GET` | `/api/odata/{Set}/{id}` | one record in its editable shape |
| `PATCH` | `/api/odata/{Set}/{id}` | partial update (only the fields sent) |
| `DELETE` | `/api/odata/{Set}/{id}` | delete |

Editable sets: `Projects`, `Tasks`, `Requirements`, `Contracts`, `CostRequests`, `Clients`.

- **`lib/crud/forms.ts`** — one definition per entity: fields, types, required, limits, enum options and lookups.
  The grid builds its add/edit form from it, and the server validates against the same definition.
  Fields not listed there cannot be written (`companyId`, ids, timestamps…).
- **`lib/crud/server.ts`** — validation (400 with per-field `details`), lookups checked to belong to the same tenant,
  unique conflicts (409), entity rules, and an `AuditLog` row for every create / update (changed fields) / delete.
  - Tasks: `completedAt` follows the status.
  - Cost requests: number `CR-####` is generated, `initiatedBy = Company`, status changes go to `CostRequestHistory`.
  - Lookups with `dependsOn` must belong to the selected parent (e.g. requirement ↔ project).
  - Requirement verification outcomes and client quotation decisions are not settable here — they belong to the client workflows.
- **Pages** — create and edit happen on their own pages, `{basePath}/new` and `{basePath}/{id}/edit`
  (e.g. `/projects/new`, `/projects/{id}/edit`), rendered by `components/crud/EntityFormPage.tsx` from the same definition.
  Saving returns to the list with a confirmation; unsaved changes warn before the tab is closed or reloaded.
  The page uses the full width: fields are grouped into the definition's `sections` (cards), with a side panel
  showing required-field progress and section links, and a sticky action bar (Cancel · Save & create another · Save).
  <kbd>Ctrl</kbd>+<kbd>S</kbd> saves; on a validation error the first invalid field is focused.
  Field options: `section`, `hint` (help text), `unit` (shown in the input, e.g. `%`, `days`), `wide` (full row).
- **Lookup dropdowns** — every `lookup` field is a searchable dropdown with **server-side paging**
  (`components/combobox/LookupSelect.tsx`, wrapping the vendored AdvancedComboBox in `components/combobox/vendor/`).
  It requests 15 rows at a time from `/api/odata/{Set}` (`$top/$skip/$count`), searches `display` + `searchFields`
  on the server, shows `detail` under each option, and loads the saved value by id on the edit page.
  `dependsOn` makes a cascade, e.g. the cost request's requirement lists only the selected project's requirements;
  changing the project clears it, and the server checks the same rule.
- **Many-to-many lookups** — kind `lookupMany` (e.g. a project's **clients**, stored in `ProjectClient`): chosen rows show as
  chips and more are added through the same paged dropdown (already chosen ones are hidden). The value is an id array;
  the server checks every id belongs to the tenant and replaces the link rows in one transaction
  (map the field to its join model in `models[...].many` in `lib/crud/server.ts`).
  In OData, to-many fields use `many` in `lib/odata/entities.ts`: `Projects.clientNames` / `clientIds` return the values
  joined with ", "; filters match when any related row matches (`clientIds eq '<id>'`, `contains(clientNames,'nile')`,
  `clientIds eq null` = no clients); they cannot be sorted. `Clients.projectIds eq '<id>'` lists a project's clients.
- **Grid** — pass `crud={forms.Projects}` to `ArGrid`: "New …" links to the create page, each row has Edit (link, or
  double-click the row) and Delete (confirmation dialog, also available on the edit page).
- **New editable entity** — add its definition to `lib/crud/forms.ts`, its model to `lib/crud/server.ts`, and two pages:
  `app/(company)/<route>/new/page.tsx` and `app/(company)/<route>/[id]/edit/page.tsx` rendering `<EntityFormPage entitySet="…" />`.

## Reports

`/reports` lists the tenant's saved reports (`ReportDefinition` table). New reports start with the workspace OData service as their data source; designs are saved through `/api/reports`.

## Tenancy and authentication

### Signing in

- **Username (or email) + password** — `/login`. Passwords are hashed with scrypt (`lib/auth/hash.ts`); 5 wrong
  attempts lock the account for 15 minutes. Minimum 8 characters with letters and numbers.
- **Google** — "Continue with Google" appears when `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are set (see `.env.example`;
  redirect URI `<APP_URL>/api/auth/google/callback`). OpenID Connect code flow with PKCE and state. Google sign-in never
  creates accounts: the email must belong to a user an administrator added; the Google account is linked on first use.
- **Sessions** — random token in an httpOnly cookie (`ac_session`), only its SHA-256 stored in `Session` (30 days, revocable).
  Signing out deletes the row. Setting a user's password signs them out everywhere; disabling a user ends their sessions.
- `proxy.ts` sends visitors without a session cookie to `/login` (API: 401). Every data request still validates the
  session in the database through `getTenantContext()`.

First administrator / account recovery:

```bash
npm run user:password -- owner@arabcomputers.example --username admin   # prints a generated password
npm run user:password -- admin --password "S0mething-long"
npm run user:password -- admin --password "short" --allow-weak   # development only: skips the strength rules
```

`npm run db:seed` creates the default administrator `admin` / `Ol.123456789` (or `SEED_ADMIN_PASSWORD`) and demo users with password `Welcome2026` (or `SEED_PASSWORD`): `sara`, `omar`
(project managers), `youssef`, `mona`, `laila` (employees), and client-portal users `nile`, `gulf`, `delta`.

### Tenancy, roles and permissions

`lib/tenant.ts#getTenantContext()` resolves, per request: session → active company (`Session.companyId`) →
`CompanyMember` (must be Active) → `UserRole` → `RolePermission`. The permission catalogue is `lib/auth/permissions.ts`.
The system role `owner` implies every permission (also ones added later). Pages use `requireTenantContext()` (redirects
to `/login`); APIs check `hasPermission(ctx, key)` — the OData sets and editable forms each declare their permission,
and the sidebar only shows what the user may open.

**Settings** (sidebar):

| Page | Permission | |
|---|---|---|
| Users `/settings/users` | `members.manage` | name, email, job title, username, password, status (Invited / Active / Disabled), roles |
| Roles `/settings/roles` | `roles.manage` | name, key, description, permissions (grouped checkboxes) |
| Portal users `/settings/client-users` | `clients.manage` | client contacts who use the client portal (also listed on each client's edit page) |
| Currencies `/settings/currencies` | `currencies.manage` | code, name, symbol, decimals, exchange rate, default, active |

Safety rules (server-side, `lib/crud/custom/`): nobody can change their own status or roles or remove themselves; only
owners can assign the owner role or change an owner's account; nobody can grant a permission they do not have; the
company always keeps an active owner; built-in roles and roles still assigned cannot be deleted; sign-in details of a
person who also belongs to another company can only be changed by that person. Users with project or task assignments
are disabled rather than removed. Password changes are recorded in the audit log as `(changed)`, never the value.

### Currencies

`Currency` (per tenant): ISO code (fixed after creation), name, symbol, decimal places, `exchangeRate` = units per 1 unit
of the default currency, `isDefault`, `isActive`. Exactly one default (its rate is 1; mirrored in
`Company.defaultCurrency`); making another currency the default does not recalculate other rates. Contracts and cost
requests store the code and pick it from a paged dropdown of active currencies; left empty, they get the default.
Currencies in use cannot be deleted — deactivate them. The migration created USD, EUR, GBP, EGP, SAR, AED with rate 1:
**set the real rates** on the Currencies page.

## Client portal and support tickets

One provider (the company running the app) serves many clients.

**Who uses what**
- **Staff** (company members) use the full app.
- **Client users** are contacts of one client (`ClientAssignment`).
  - Staff add them under Settings → Portal users, or from the client's edit page.
  - The form takes a name, an email, and an optional username and password. Google sign-in works when the email matches.
  - A person who already has an account keeps their own sign-in details.
  - Revoking access ends their portal sessions.

**Signing in**
- Staff membership wins.
- Otherwise a client user gets a portal session bound to their client (`Session.clientId`) and always lands on `/portal`.
- Portal sessions cannot open staff pages or the OData API. Staff are sent from `/portal` back to the app.

**The portal** (`app/portal`, `lib/portal.ts`, `lib/portal-data.ts`) is read-only apart from tickets. Every query is
scoped by `clientScope` to the session's company and client, never by ids from the request:

- **Overview**: active projects, average progress, contracts, open tickets ("waiting on you"), and project progress.
- **Projects**: progress, task counts by status, upcoming work, requirements (not drafts), contracts and tickets.
- **Contracts**: only Sent, Signed, Active, Expired or Terminated contracts, not internal drafts.
- **Support**: open a ticket (subject, project, category, priority, description), read replies, reply, and mark as solved.
  - A reply reopens a Resolved or Closed ticket.
  - A reply hands a "Waiting on client" ticket back to staff.

**Tickets, staff side** (`/tickets`; `tickets.read` to view, `tickets.manage` to edit):
- Create and edit tickets for a client. The project must belong to that client. Numbers are `TCK-0001`, assigned automatically.
- Set the assignee and the status: Open → In progress → Waiting on client → Resolved → Closed.
- `resolvedAt` and `closedAt` are recorded automatically when the status changes.
- The edit page has the conversation. Staff reply to the client or add **internal notes**, which the client never sees.
- The first public reply moves an Open ticket to In progress.

**APIs**
- `GET` / `POST /api/tickets/{id}/comments` (staff)
- `POST /api/portal/tickets`
- `POST /api/portal/tickets/{id}/comments`
- `POST /api/portal/tickets/{id}/close`
