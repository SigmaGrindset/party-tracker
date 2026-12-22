import { getPool } from "@/server/db";
import { setupDb } from "./setup-db";

const NEEDED = ["DATABASE_URL", "OWNER_EMAIL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"];

/** Runs before the live app is built. Anything wrong here stops the deploy, so the old version stays online. */
async function main() {
  if (process.env.VERCEL_ENV !== "production") {
    return console.log("Not the live app, so the database stays as it is");
  }
  const missing = NEEDED.filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Missing in Vercel's settings: ${missing.join(", ")}`);
  await setupDb(process.env.OWNER_EMAIL!);
  await getPool().end();
  console.log("Database ready");
}

main().then(
  () => process.exit(0),
  (error: Error) => {
    console.error("Database setup failed.", error.message || error);
    process.exit(1);
  },
);
