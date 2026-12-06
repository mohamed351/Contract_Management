/**
 * Development seed. Idempotent on the company slug: re-running wipes and recreates
 * that tenant's demo data only.
 *
 *   npm run db:seed
 */
import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  PrismaClient,
  type CostRequestStatus,
  type CostRequestType,
  type ContractStatus,
  type Priority,
  type ProjectStatus,
  type RequirementStatus,
  type TaskStatus,
  type TicketStatus,
} from "../lib/generated/prisma/client";
import { hashPassword } from "../lib/auth/hash";
import { PERMISSION_KEYS } from "../lib/auth/permissions";

const url = process.env.DATABASE_URL!;
const adapter =
  process.env.DB_PROVIDER === "postgresql"
    ? new PrismaPg({ connectionString: url })
    : new PrismaBetterSqlite3({ url });
const db = new PrismaClient({ adapter });

// Deterministic PRNG so every seed produces the same data.
let s = 42;
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const int = (min: number, max: number) => Math.floor(rnd() * (max - min + 1)) + min;
const day = 86_400_000;
const today = new Date(Date.UTC(2026, 11, 1));
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * day);

const PERMISSIONS = PERMISSION_KEYS;

const ROLES: Record<string, { name: string; perms: string[] | "*" }> = {
  owner: { name: "Company Owner", perms: "*" },
  pm: {
    name: "Project Manager",
    perms: PERMISSIONS.filter((p) => /^(clients\.read|projects|tasks|requirements\.(read|manage)|contracts\.read|costs\.(read|manage)|tickets|reports)/.test(p)),
  },
  employee: { name: "Employee", perms: ["projects.read", "tasks.read", "tasks.manage", "requirements.read", "tickets.read", "reports.read"] },
  client: { name: "Client", perms: ["projects.read", "requirements.read", "requirements.verify", "contracts.read", "costs.read"] },
};

/** Passwords of the seeded users (development only). */
const SEED_PASSWORD = process.env.SEED_PASSWORD || "Welcome2026";
const SEED_ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || "Ol.123456789";

async function main() {
  const slug = process.env.DEV_COMPANY_SLUG || "arabcomputers";
  const passwordHash = await hashPassword(SEED_PASSWORD);
  const adminPasswordHash = await hashPassword(SEED_ADMIN_PASSWORD);

  // ── permissions (global) ──
  for (const key of PERMISSIONS) {
    await db.permission.upsert({ where: { key }, update: {}, create: { key } });
  }
  const perms = await db.permission.findMany();

  // ── tenant ──
  await db.company.deleteMany({ where: { slug } });
  const company = await db.company.create({
    data: {
      name: "ArabComputers",
      slug,
      isPlatformOwner: true,
      status: "Active",
      subscriptions: { create: { plan: "Internal", status: "Active", seats: 50 } },
    },
  });
  const companyId = company.id;

  const roles: Record<string, string> = {};
  for (const [key, r] of Object.entries(ROLES)) {
    const role = await db.role.create({
      data: {
        companyId,
        key,
        name: r.name,
        isSystem: true,
        permissions: {
          create: perms
            .filter((p) => r.perms === "*" || r.perms.includes(p.key))
            .map((p) => ({ permissionId: p.id })),
        },
      },
    });
    roles[key] = role.id;
  }

  // ── employees ──
  // [email, name, role, title, username]
  const people = [
    ["owner@arabcomputers.example", "Mohamed Ali", "owner", "CEO", "admin"],
    ["pm1@arabcomputers.example", "Sara Hassan", "pm", "Project Manager", "sara"],
    ["pm2@arabcomputers.example", "Omar Khaled", "pm", "Project Manager", "omar"],
    ["dev1@arabcomputers.example", "Youssef Adel", "employee", "Developer", "youssef"],
    ["dev2@arabcomputers.example", "Mona Samir", "employee", "Developer", "mona"],
    ["qa1@arabcomputers.example", "Laila Fathy", "employee", "QA Engineer", "laila"],
  ] as const;
  const members: string[] = [];
  for (const [email, name, role, title, username] of people) {
    const hash = username === "admin" ? adminPasswordHash : passwordHash;
    const user = await db.user.upsert({
      where: { email },
      update: { name, username, passwordHash: hash, failedLogins: 0, lockedUntil: null },
      create: { email, name, username, passwordHash: hash },
    });
    const m = await db.companyMember.create({
      data: { companyId, userId: user.id, title, status: "Active", roles: { create: { roleId: roles[role] } } },
    });
    members.push(m.id);
  }

  // ── currencies (USD default; rates per 1 USD) ──
  const currencies = [
    ["USD", "US Dollar", "$", 1],
    ["EUR", "Euro", "€", 0.92],
    ["GBP", "Pound Sterling", "£", 0.79],
    ["EGP", "Egyptian Pound", "E£", 48.5],
    ["SAR", "Saudi Riyal", "SAR", 3.75],
    ["AED", "UAE Dirham", "AED", 3.6725],
  ] as const;
  for (const [code, name, symbol, rate] of currencies) {
    await db.currency.create({ data: { companyId, code, name, symbol, exchangeRate: rate, isDefault: code === "USD" } });
  }

  // ── clients ──
  const clientNames = ["Nile Logistics", "Gulf Retail Group", "Delta Health", "Cairo Fintech", "Red Sea Resorts", "Atlas Education"];
  const clients = [];
  for (const name of clientNames) {
    const short = name.split(" ")[0].toLowerCase();
    clients.push(
      await db.client.create({
        data: {
          companyId,
          name,
          contactName: `${pick(["Ahmed", "Hana", "Karim", "Nour", "Tarek"])} ${pick(["Mostafa", "Ibrahim", "Saleh", "Nabil"])}`,
          email: `contact@${short}.example`,
          phone: `+20 10 ${int(1000, 9999)} ${int(1000, 9999)}`,
          assignments: { create: { companyId, invitedEmail: `pm@${short}.example`, status: "Invited" } },
        },
      }),
    );
  }

  // ── contract types ──
  const contractTypes = await Promise.all(
    ["Fixed Price", "Time & Materials", "Maintenance & Support", "NDA"].map((name) =>
      db.contractType.create({ data: { companyId, name } }),
    ),
  );

  // ── client-portal users (one contact for each of the first three clients) ──
  // [client index, email, name, username]
  const portalPeople = [
    [0, "contact@nile-logistics.example", "Hany Mostafa", "nile"],
    [1, "contact@gulf-retail.example", "Reem Al-Saud", "gulf"],
    [2, "contact@delta-health.example", "Dina Ibrahim", "delta"],
  ] as const;
  const portalUsers: Record<string, string> = {}; // clientId → userId
  for (const [ci, email, name, username] of portalPeople) {
    const user = await db.user.upsert({
      where: { email },
      update: { name, username, passwordHash, failedLogins: 0, lockedUntil: null },
      create: { email, name, username, passwordHash },
    });
    await db.clientAssignment.create({
      data: { companyId, clientId: clients[ci].id, userId: user.id, invitedEmail: email, status: "Active", acceptedAt: today },
    });
    portalUsers[clients[ci].id] = user.id;
  }
  const staffUserIds = await db.companyMember.findMany({ where: { companyId }, select: { id: true, userId: true } });
  const ticketSubjects = [
    ["Cannot export the monthly report", "Bug"], ["How do we add a new branch?", "Question"], ["Add a field for the tax number", "ChangeRequest"],
    ["Password reset email not received", "Access"], ["Slow loading on the dashboard", "Bug"], ["Training session for new staff", "Other"],
  ] as const;
  const tkStatuses: TicketStatus[] = ["Open", "InProgress", "WaitingOnClient", "Resolved", "Closed"];
  let tkSeq = 1;

  // ── projects, tasks, requirements, contracts, cost requests ──
  const projectNames = [
    "Fleet Tracking Portal", "E-Commerce Revamp", "Patient Records System", "Mobile Wallet App",
    "Booking Engine", "Learning Management System", "Warehouse Automation", "Loyalty Program",
    "HR Self-Service", "Analytics Data Lake",
  ];
  const pStatuses: ProjectStatus[] = ["Active", "Active", "Active", "Planned", "OnHold", "Completed"];
  const tStatuses: TaskStatus[] = ["ToDo", "InProgress", "InProgress", "Blocked", "Completed", "Completed", "Reopened"];
  const rStatuses: RequirementStatus[] = ["Draft", "Approved", "InProgress", "Implemented", "UnderVerification", "Verified", "Rejected", "ChangeRequested"];
  const priorities: Priority[] = ["Low", "Medium", "Medium", "High", "Critical"];
  const cTypes: CostRequestType[] = ["AdditionalFeature", "ScopeChange", "AdditionalHours", "ChangeRequest", "AdditionalResources", "Maintenance"];
  const cStatuses: CostRequestStatus[] = ["Draft", "Submitted", "UnderReview", "QuotationSent", "ClientApproved", "ClientRejected", "InProgress", "Completed"];
  const ctStatuses: ContractStatus[] = ["Draft", "PendingApproval", "Signed", "Active", "Active", "Expired"];
  const taskVerbs = ["Design", "Implement", "Test", "Review", "Deploy", "Document", "Refactor", "Integrate"];
  const taskNouns = ["login flow", "dashboard", "API endpoints", "reports module", "notifications", "payment gateway", "search", "user roles", "data import", "audit trail"];

  let reqSeq = 1, crSeq = 1, ctSeq = 1;
  for (let i = 0; i < projectNames.length; i++) {
    const client = clients[i % clients.length];
    const status = pick(pStatuses);
    const start = addDays(today, -int(30, 300));
    const project = await db.project.create({
      data: {
        companyId,
        // Every third project is shared by two clients.
        clients: {
          create: [client, ...(i % 3 === 0 ? [clients[(i + 1) % clients.length]] : [])].map((c) => ({ clientId: c.id })),
        },
        code: `PRJ-${String(i + 1).padStart(3, "0")}`,
        name: projectNames[i],
        description: `${projectNames[i]} for ${client.name}.`,
        status,
        progress: status === "Completed" ? 100 : status === "Planned" ? 0 : int(10, 90),
        budget: int(20, 400) * 1000,
        startDate: start,
        endDate: addDays(start, int(90, 420)),
        members: {
          create: [
            { companyMemberId: members[1 + (i % 2)], role: "ProjectManager" },
            { companyMemberId: members[3] },
            { companyMemberId: members[4 + (i % 2)] },
          ],
        },
      },
    });

    const taskIds: string[] = [];
    for (let t = 0; t < int(6, 12); t++) {
      const ts = pick(tStatuses);
      const due = addDays(today, int(-30, 60));
      const task = await db.task.create({
        data: {
          companyId,
          projectId: project.id,
          title: `${pick(taskVerbs)} ${pick(taskNouns)}`,
          status: ts,
          priority: pick(priorities),
          startDate: addDays(due, -int(5, 20)),
          dueDate: due,
          completedAt: ts === "Completed" ? addDays(due, -int(0, 5)) : null,
          assignments: { create: { companyMemberId: members[3 + (t % 3)] } },
        },
      });
      taskIds.push(task.id);
    }

    for (let r = 0; r < int(3, 6); r++) {
      await db.requirement.create({
        data: {
          companyId,
          projectId: project.id,
          code: `REQ-${String(reqSeq++).padStart(4, "0")}`,
          title: `The system shall support ${pick(taskNouns)}`,
          acceptanceCriteria: "Given a signed-in user, when the feature is used, then the expected result is shown.",
          status: pick(rStatuses),
          priority: pick(priorities),
          tasks: { create: taskIds.slice(r, r + 2).map((taskId) => ({ taskId })) },
        },
      });
    }

    const cStart = start;
    await db.contract.create({
      data: {
        companyId,
        clientId: client.id,
        projectId: project.id,
        contractTypeId: pick(contractTypes).id,
        number: `CT-2026-${String(ctSeq++).padStart(3, "0")}`,
        title: `${projectNames[i]} — Services Agreement`,
        status: pick(ctStatuses),
        value: int(20, 400) * 1000,
        currency: "USD",
        startDate: cStart,
        endDate: addDays(today, int(-20, 200)),
        renewalReminderDays: 30,
      },
    });

    for (let k = 0; k < int(1, 3); k++) {
      const [subject, category] = pick(ticketSubjects);
      const tks = pick(tkStatuses);
      const fromClient = Boolean(portalUsers[client.id]) && rnd() > 0.3;
      const created = addDays(today, -int(1, 40));
      const staff = staffUserIds[1 + (i % 2)];
      await db.supportTicket.create({
        data: {
          companyId,
          number: `TCK-${String(tkSeq++).padStart(4, "0")}`,
          subject,
          body: `${subject}. Please advise.

Project: ${projectNames[i]}.`,
          category,
          priority: pick(priorities),
          status: tks,
          clientId: client.id,
          projectId: project.id,
          assigneeId: tks === "Open" ? null : staff.id,
          createdById: fromClient ? portalUsers[client.id] : staff.userId,
          source: fromClient ? "client" : "staff",
          createdAt: created,
          resolvedAt: tks === "Resolved" || tks === "Closed" ? addDays(created, 2) : null,
          closedAt: tks === "Closed" ? addDays(created, 3) : null,
          comments:
            tks === "Open"
              ? undefined
              : {
                  create: [
                    { authorId: staff.userId, body: "Thanks — we are looking into it.", createdAt: addDays(created, 1) },
                    { authorId: staff.userId, body: "Checked the logs; likely related to last week's deployment.", isInternal: true, createdAt: addDays(created, 1) },
                    ...(portalUsers[client.id] && tks !== "WaitingOnClient"
                      ? [{ authorId: portalUsers[client.id], body: "Thank you for the quick reply.", createdAt: addDays(created, 2) }]
                      : []),
                    ...(tks === "WaitingOnClient"
                      ? [{ authorId: staff.userId, body: "Could you send a screenshot of the error?", createdAt: addDays(created, 2) }]
                      : []),
                  ],
                },
        },
      });
    }

    for (let c = 0; c < int(1, 3); c++) {
      const est = int(2, 40) * 500;
      const cs = pick(cStatuses);
      await db.costRequest.create({
        data: {
          companyId,
          projectId: project.id,
          number: `CR-${String(crSeq++).padStart(4, "0")}`,
          title: `${pick(["Add", "Extend", "Change", "Support"])} ${pick(taskNouns)}`,
          type: pick(cTypes),
          priority: pick(priorities),
          status: cs,
          initiatedBy: rnd() > 0.5 ? "Client" : "Company",
          estimatedCost: est,
          approvedCost: ["ClientApproved", "InProgress", "Completed"].includes(cs) ? est : null,
          estimatedHours: est / 50,
          expectedDeliveryDate: addDays(today, int(10, 90)),
          history: { create: { toStatus: cs } },
        },
      });
    }
  }

  const counts = await Promise.all([
    db.project.count({ where: { companyId } }),
    db.task.count({ where: { companyId } }),
    db.requirement.count({ where: { companyId } }),
    db.contract.count({ where: { companyId } }),
    db.costRequest.count({ where: { companyId } }),
    db.supportTicket.count({ where: { companyId } }),
  ]);
  console.log(`✓ Seeded "${company.name}" (${slug}): ${counts.join(" / ")} projects/tasks/requirements/contracts/cost requests/tickets`);
  console.log(`  Client portal: nile / gulf / delta / ${SEED_PASSWORD}`);
  console.log(`  Sign in as "admin" / ${SEED_ADMIN_PASSWORD} (owner), or sara / omar / youssef / mona / laila / ${SEED_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
