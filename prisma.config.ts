import "dotenv/config";
import { defineConfig, env } from "prisma/config";

/**
 * One schema per provider (Prisma needs a literal provider in each file):
 *   DB_PROVIDER=sqlite      → prisma/schema.prisma            (development)
 *   DB_PROVIDER=postgresql  → prisma/postgres/schema.prisma   (production)
 *
 * prisma/schema.prisma is the source of truth; `npm run db:schema:pg` regenerates the Postgres copy.
 * Migration histories are kept separately because the SQL differs per provider.
 */
const isPostgres = (process.env.DB_PROVIDER ?? "sqlite") === "postgresql";

export default defineConfig({
  schema: isPostgres ? "prisma/postgres/schema.prisma" : "prisma/schema.prisma",
  migrations: {
    path: isPostgres ? "prisma/postgres/migrations" : "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
