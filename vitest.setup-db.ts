import { startLocalDb } from "./scripts/local-db";
import { setupDb } from "./scripts/setup-db";
import { getPool } from "./src/server/db";

export default async function setup() {
  const local = await startLocalDb(Number(new URL(process.env.DATABASE_URL!).port));
  await setupDb(process.env.OWNER_EMAIL!);
  await getPool().end();
  return local.stop;
}
