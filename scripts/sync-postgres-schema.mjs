// Copies prisma/schema.prisma → prisma/postgres/schema.prisma with provider = "postgresql".
// Run after every schema change: `npm run db:schema:pg` (also runs automatically before Postgres generate/migrate).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = resolve(root, "prisma/schema.prisma");
const dest = resolve(root, "prisma/postgres/schema.prisma");

let schema = readFileSync(src, "utf8");
const before = schema;
schema = schema.replace(
  /(datasource\s+db\s*\{[^}]*?provider\s*=\s*)"sqlite"/,
  '$1"postgresql"',
);
if (schema === before) {
  console.error('Could not find `provider = "sqlite"` in the datasource block of prisma/schema.prisma');
  process.exit(1);
}
// The generated client lives in the same place for both providers.
schema = schema.replace('output   = "../lib/generated/prisma"', 'output   = "../../lib/generated/prisma"');
schema =
  "// ⚠ GENERATED from prisma/schema.prisma by scripts/sync-postgres-schema.mjs — do not edit.\n" +
  schema;

mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, schema);
console.log("✓ prisma/postgres/schema.prisma updated");
