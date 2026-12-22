import { applyOp, applyUndo, type Op, type Undo } from "./apply";
import type { Sheet } from "./sheet";

/** A change that can still be undone, and how. */
export interface Done {
  id: string;
  undo: Undo;
}

/** The numbers, and the changes behind them that can still be undone, oldest first. */
export interface Numbers {
  sheet: Sheet;
  done: Done[];
}

/** The numbers as the server keeps them. */
export interface StoredNumbers extends Numbers {
  version: number;
  savedIds: string[];
}

export interface StoredNotes {
  notes: string;
  notesVersion: number;
  /** Ids of the newest saves. The last one wrote the notes above, unless they were never changed. */
  noteSaves: string[];
}

export interface NotesSave {
  id: string;
  notes: string;
  /** The version this text was written on top of. */
  base: number;
  /** Earlier saves of this text that never got an answer. They may have arrived. */
  tried: string[];
}

/** More than several evenings of play, for a device that was closed right after a tap. */
const KEPT_IDS = 500;
const KEPT_UNDOS = 50;
const KEPT_NOTE_SAVES = 50;
export const MAX_TRIED = 100;

const CHANGED_ELSEWHERE =
  "These numbers changed on your other device, so I loaded the new ones. Your edit wasn't saved.";
const CHANGED_SINCE_EDIT = "Something changed on your other device since that edit, so it can't be undone.";

const refuse = (reason: string) => ({ ok: false as const, reason });

/** One change on top of the numbers. Undo takes back what that change really did, and only if it was made. */
export function applyTo({ sheet, done }: Numbers, op: Op): ({ ok: true } & Numbers) | { ok: false; reason: string } {
  if (op.type !== "undo") {
    const result = applyOp(sheet, op);
    return result.ok ? { ok: true, sheet: result.sheet, done: [...done, { id: op.id, undo: result.undo }] } : result;
  }
  const target = done.find((entry) => entry.id === op.of);
  if (!target) return refuse("That can't be undone any more");
  // This puts a whole old sheet back, so it would wipe anything that happened after the edit.
  if (target.undo.type === "restore" && target !== done.at(-1)) return refuse(CHANGED_SINCE_EDIT);
  return { ok: true, sheet: applyUndo(sheet, target.undo), done: done.filter((entry) => entry !== target) };
}

/** What the server does with a change: applies it to the newest numbers, once. */
export function saveChange(stored: StoredNumbers, op: Op): { saved: boolean; reason?: string; stored: StoredNumbers } {
  if (stored.savedIds.includes(op.id)) return { saved: true, stored };
  const outdated = op.type === "edit" && op.base !== stored.version;
  const result = outdated ? refuse(CHANGED_ELSEWHERE) : applyTo(stored, op);
  // Refused changes count too. The device that sent one was wrong about the numbers, and without this
  // its next edit could have the right version by accident.
  const version = stored.version + 1;
  if (!result.ok) return { saved: false, reason: result.reason, stored: { ...stored, version } };
  return {
    saved: true,
    stored: {
      version,
      sheet: result.sheet,
      done: result.done.slice(-KEPT_UNDOS),
      savedIds: [...stored.savedIds, op.id].slice(-KEPT_IDS),
    },
  };
}

/** What the server does with notes: saves them, unless they'd overwrite something this device hasn't seen. */
export function saveNotesOn(stored: StoredNotes, save: NotesSave): { saved: boolean; stored: StoredNotes } {
  if (stored.noteSaves.includes(save.id) || save.notes === stored.notes) return { saved: true, stored };
  const seen = save.base === stored.notesVersion || save.tried.includes(stored.noteSaves.at(-1) ?? "");
  if (!seen) return { saved: false, stored };
  return {
    saved: true,
    stored: {
      notes: save.notes,
      notesVersion: stored.notesVersion + 1,
      noteSaves: [...stored.noteSaves, save.id].slice(-KEPT_NOTE_SAVES),
    },
  };
}
