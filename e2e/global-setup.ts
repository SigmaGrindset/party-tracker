import { getPool } from "@/server/db";
import { setupDb } from "../scripts/setup-db";

export default async function globalSetup() {
  await setupDb(process.env.OWNER_EMAIL!);
  await getPool().end();
}
