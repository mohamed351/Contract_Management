/**
 * Sets (or resets) a user's sign-in details — for the first administrator or account recovery.
 *
 *   npm run user:password -- <email-or-username> [--username <name>] [--password <pw>] [--allow-weak]
 *
 * Without --password a random one is generated and printed. Unlocks the account and
 * signs the user out of every session. --allow-weak skips the strength rules (development only;
 * refused when NODE_ENV=production).
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { hashPassword, passwordProblem } from "../lib/auth/hash";

const url = process.env.DATABASE_URL!;
const db = new PrismaClient({
  adapter: process.env.DB_PROVIDER === "postgresql" ? new PrismaPg({ connectionString: url }) : new PrismaBetterSqlite3({ url }),
});

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const login = process.argv[2]?.toLowerCase();
  if (!login || login.startsWith("--")) {
    console.error("Usage: npm run user:password -- <email-or-username> [--username <name>] [--password <pw>]");
    process.exit(2);
  }
  const user = await db.user.findFirst({ where: login.includes("@") ? { email: login } : { username: login } });
  if (!user) throw new Error(`No user "${login}"`);

  const username = arg("username")?.toLowerCase();
  if (username && !/^[a-z0-9._-]{3,40}$/.test(username)) throw new Error("Username: 3–40 of a-z 0-9 . _ -");
  const generated = !arg("password");
  const password = arg("password") ?? `${randomBytes(9).toString("base64url")}7a`;
  const problem = passwordProblem(password);
  const allowWeak = process.argv.includes("--allow-weak");
  if (allowWeak && process.env.NODE_ENV === "production") throw new Error("--allow-weak is not allowed in production");
  if (problem && !allowWeak) throw new Error(`${problem} (use --allow-weak to override in development)`);
  if (problem) console.warn(`! Weak password accepted (${problem}). Change it before going live.`);

  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(password), failedLogins: 0, lockedUntil: null, ...(username ? { username } : {}) },
  });
  await db.session.deleteMany({ where: { userId: user.id } });
  console.log(`✓ ${user.email}${username ? ` (username: ${username})` : user.username ? ` (username: ${user.username})` : ""}`);
  if (generated) console.log(`  password: ${password}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
