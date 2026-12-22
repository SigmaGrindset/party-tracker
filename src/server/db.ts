import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";

let pool: Pool | undefined;

/** The database connection, made on first use so the app can be built without a database. */
export function getPool(): Pool {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DB_POOL_MAX ?? 5),
      // The free database sleeps when nobody plays and needs a moment to wake up.
      connectionTimeoutMillis: 15_000,
    });
    // Without a listener, a dropped idle connection would stop the whole server.
    pool.on("error", (error) => console.error("Database connection dropped:", error.message));
    attachDatabasePool(pool);
  }
  return pool;
}
