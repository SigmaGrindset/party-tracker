import type { PoolClient } from "pg";
import type { Op, Undo } from "@/rules/apply";
import { saveChange, saveNotesOn, type NotesSave, type StoredNotes, type StoredNumbers } from "@/rules/saving";
import type { Loaded, Sheet } from "@/rules/sheet";
import { getPool } from "./db";

export interface SavedOp {
  saved: boolean;
  reason?: string;
  version: number;
  sheet: Sheet;
  /** How this change will be undone. */
  undo?: Undo;
}

export interface SavedNotes {
  saved: boolean;
  notes: string;
  notesVersion: number;
}

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  let failure: Error | undefined;
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    failure = error as Error;
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release(failure);
  }
}

export async function loadCharacter(email: string): Promise<Loaded | null> {
  const { rows } = await getPool().query<Loaded>(
    `select id, version, sheet, notes, notes_version as "notesVersion", note_saves as "noteSaves",
       recent_ops[greatest(1, cardinality(recent_ops) - 49):] as "recentOps"
     from characters where owner_email = $1`,
    [email.toLowerCase()],
  );
  return rows[0] ?? null;
}

/** Applies one change to the newest numbers. A change that was already saved isn't applied again. */
export function saveOp(email: string, op: Op): Promise<SavedOp | null> {
  return inTransaction(async (client) => {
    const { rows } = await client.query<StoredNumbers>(
      `select version, sheet, undos as done, recent_ops as "savedIds" from characters where owner_email = $1 for update`,
      [email.toLowerCase()],
    );
    if (!rows[0]) return null;
    const { saved, reason, stored } = saveChange(rows[0], op);
    if (stored !== rows[0]) {
      await client.query(
        `update characters set version = $2, sheet = $3, undos = $4, recent_ops = $5, updated_at = now()
         where owner_email = $1`,
        [email.toLowerCase(), stored.version, JSON.stringify(stored.sheet), JSON.stringify(stored.done), stored.savedIds],
      );
    }
    const undo = stored.done.find((entry) => entry.id === op.id)?.undo;
    return { saved, reason, version: stored.version, sheet: stored.sheet, undo };
  });
}

/** Saves the notes, unless that would overwrite something this device hasn't seen. */
export function saveNotes(email: string, save: NotesSave): Promise<SavedNotes | null> {
  return inTransaction(async (client) => {
    const { rows } = await client.query<StoredNotes>(
      `select notes, notes_version as "notesVersion", note_saves as "noteSaves"
       from characters where owner_email = $1 for update`,
      [email.toLowerCase()],
    );
    if (!rows[0]) return null;
    const { saved, stored } = saveNotesOn(rows[0], save);
    if (stored !== rows[0]) {
      await client.query(
        "update characters set notes = $2, notes_version = $3, note_saves = $4, updated_at = now() where owner_email = $1",
        [email.toLowerCase(), stored.notes, stored.notesVersion, stored.noteSaves],
      );
    }
    return { saved, notes: stored.notes, notesVersion: stored.notesVersion };
  });
}

export async function addCharacter(email: string, sheet: Sheet): Promise<"added" | "already there"> {
  const { rowCount } = await getPool().query(
    "insert into characters (owner_email, sheet) values ($1, $2) on conflict (owner_email) do nothing",
    [email.toLowerCase(), JSON.stringify(sheet)],
  );
  return rowCount ? "added" : "already there";
}
