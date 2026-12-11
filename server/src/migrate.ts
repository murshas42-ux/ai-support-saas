// CLI: apply the fresh Postgres schema (drizzle/0001_postgres_init.sql).
//
//   DATABASE_URL=postgres://... npx tsx server/src/migrate.ts
//   # or, compiled:  DATABASE_URL=postgres://... node dist/migrate.js
//
// Idempotent: the SQL uses CREATE TABLE IF NOT EXISTS / CREATE UNIQUE
// INDEX IF NOT EXISTS and DO blocks that swallow duplicate_object for
// the enum types, so it is safe to run more than once. It never drops
// anything and never touches existing rows.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error(
      "DATABASE_URL is not set. Set it to your Postgres connection string first.",
    );
    process.exit(1);
  }

  // drizzle/ lives at the port root, two levels above server/src when
  // running from source; when compiled to server/dist it is three levels
  // up. Resolve by walking up until the file is found.
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    join(here, "..", "..", "drizzle", "0001_postgres_init.sql"),
    join(here, "..", "..", "..", "drizzle", "0001_postgres_init.sql"),
  ];
  let sql: string | null = null;
  for (const candidate of candidates) {
    try {
      sql = readFileSync(candidate, "utf8");
      break;
    } catch {
      // try the next candidate
    }
  }
  if (sql === null) {
    console.error(
      "Could not find drizzle/0001_postgres_init.sql next to the port root.",
    );
    process.exit(1);
  }

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    // node-postgres sends the whole string as one simple query, which
    // Postgres executes statement by statement.
    await client.query(sql);
    console.log("Migration applied: 0001_postgres_init.sql (17 tables).");
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
