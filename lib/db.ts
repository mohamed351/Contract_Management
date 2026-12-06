import "server-only";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";

/**
 * Prisma client singleton.
 *
 * DB_PROVIDER picks the driver adapter (Prisma 7 requires one):
 *   sqlite      → better-sqlite3   (development)
 *   postgresql  → node-postgres    (production)
 *
 * The generated client must match the provider: run `prisma generate` with the
 * same DB_PROVIDER that the app runs with (`npm run build` does this).
 */
export const dbProvider = (process.env.DB_PROVIDER ?? "sqlite") as "sqlite" | "postgresql";

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  const adapter =
    dbProvider === "postgresql"
      ? new PrismaPg({ connectionString: url })
      : new PrismaBetterSqlite3({ url });

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient> };

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
