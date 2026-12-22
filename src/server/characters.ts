import type { PoolClient } from "pg";
import { applyOp, type Op } from "@/rules/apply";
import type { Loaded, Sheet } from "@/rules/sheet";
import { getPool } from "./db";

const KEPT_OPS = 50;
const CHANGED_ELSEWHERE =
  "These numbers changed on your other device, so I loaded the new ones. Your edit wasn't saved.";

export interface SavedOp {
  saved: boolean;
  reason?: string;
  version: number;
  sheet: Sheet;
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
    `select id, version, sheet, notes, notes_version as "notesVersion", recent_ops as "recentOps"
     from characters where owner_email = $1`,
    [email.toLowerCase()],
  );
  return rows[0] ?? null;
}

/** Applies one change to the newest numbers. A change that was already saved isn't applied again. */
export function saveOp(email: string, op: Op): Promise<SavedOp | null> {
  return inTransaction(async (client) => {
    const { rows } = await client.query<{ id: string; version: number; sheet: Sheet; recent_ops: string[] }>(
      "select id, version, sheet, recent_ops from characters where owner_email = $1 for update",
      [email.toLowerCase()],
    );
    const row = rows[0];
    if (!row) return null;
    const { version, sheet } = row;

    if (row.recent_ops.includes(op.id)) return { saved: true, version, sheet };
    if (op.type === "edit" && op.base !== version) return { saved: false, reason: CHANGED_ELSEWHERE, version, sheet };

    const result = applyOp(sheet, op);
    if (!result.ok) return { saved: false, reason: result.reason, version, sheet };

    await client.query(
      "update characters set sheet = $2, version = $3, recent_ops = $4, updated_at = now() where id = $1",
      [row.id, JSON.stringify(result.sheet), version + 1, [...row.recent_ops, op.id].slice(-KEPT_OPS)],
    );
    return { saved: true, version: version + 1, sheet: result.sheet };
  });
}

/** Saves the notes, unless they changed since the version this device started from. */
export async function saveNotes(email: string, notes: string, base: number): Promise<SavedNotes | null> {
  const { rows } = await getPool().query<{ notesVersion: number }>(
    `update characters set notes = $2, notes_version = notes_version + 1, updated_at = now()
     where owner_email = $1 and notes_version = $3 returning notes_version as "notesVersion"`,
    [email.toLowerCase(), notes, base],
  );
  if (rows[0]) return { saved: true, notes, notesVersion: rows[0].notesVersion };
  const current = await loadCharacter(email);
  // When the text already matches, an earlier try was saved and only its reply got lost.
  return current && { saved: current.notes === notes, notes: current.notes, notesVersion: current.notesVersion };
}

export async function addCharacter(email: string, sheet: Sheet): Promise<"added" | "already there"> {
  const { rowCount } = await getPool().query(
    "insert into characters (owner_email, sheet) values ($1, $2) on conflict (owner_email) do nothing",
    [email.toLowerCase(), JSON.stringify(sheet)],
  );
  return rowCount ? "added" : "already there";
}
