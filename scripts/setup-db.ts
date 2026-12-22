import { readFile } from "node:fs/promises";
import { zoro } from "@/rules/cleric";
import { addCharacter } from "@/server/characters";
import { getPool } from "@/server/db";

/** Creates the tables and adds Zoro. Safe to run again: it never changes a character that exists. */
export async function setupDb(ownerEmail: string): Promise<void> {
  await getPool().query(await readFile("src/server/schema.sql", "utf8"));
  await addCharacter(ownerEmail, zoro());
}
