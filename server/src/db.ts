// Postgres connection for the standalone multi-tenant AI support SaaS.
//
// Requires DATABASE_URL (e.g. a Neon free-tier Postgres connection
// string). Fails fast with a clear error if it is missing, so a server
// started without a database never silently runs against nothing.

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

export { schema };

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is not set. Set it to your Postgres connection string " +
      "(e.g. Neon free tier) before starting the server.",
  );
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Neon free tier is fine with a small pool; the server is a single
  // low-traffic process. Keep it small so idle connections do not pile up.
  max: 10,
});

export const db = drizzle(pool, { schema });
export type Db = typeof db;
