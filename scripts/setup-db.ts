import { readFile } from "node:fs/promises";
import { getMigrations } from "better-auth/db/migration";
import { zoro } from "@/rules/cleric";
import { getAuth } from "@/server/auth";
import { addCharacter } from "@/server/characters";
import { getPool } from "@/server/db";

/** Creates the tables and adds Zoro. Safe to run again: it never changes a character that exists. */
export async function setupDb(ownerEmail: string): Promise<void> {
  await (await getMigrations(getAuth().options)).runMigrations();
  await getPool().query(await readFile("src/server/schema.sql", "utf8"));
  await addCharacter(ownerEmail, zoro());
}
