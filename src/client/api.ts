import type { Op } from "@/rules/apply";
import type { NotesSave } from "@/rules/saving";
import type { LoadResult, SendResult } from "./tracker-store";

export type NotesResult =
  /** notes is what the server has now. After "saved" it can still differ, when the other device added something. */
  | { kind: "saved" | "conflict"; notes: string; version: number }
  | { kind: "offline" }
  | { kind: "login" };

/** Longer than the free database needs to wake up. */
const GIVE_UP_AFTER = 25_000;
/** Browsers refuse a save that may outlive the page when it's over 64 KB. */
const KEEPALIVE_LIMIT = 60_000;

/** The status and the JSON answer, or null when there's no usable answer. */
async function ask(url: string, method = "GET", data?: unknown) {
  const body = data === undefined ? undefined : JSON.stringify(data);
  try {
    const response = await fetch(url, {
      method,
      body,
      headers: body ? { "content-type": "application/json" } : undefined,
      keepalive: body !== undefined && new TextEncoder().encode(body).length < KEEPALIVE_LIMIT,
      cache: "no-store",
      signal: AbortSignal.timeout(GIVE_UP_AFTER),
    });
    return { status: response.status, json: await response.json() };
  } catch {
    return null;
  }
}

const mustLogin = (status: number) => status === 401 || status === 403;

export async function loadCharacter(): Promise<LoadResult> {
  const reply = await ask("/api/sheet");
  if (reply?.status === 200) return { kind: "loaded", loaded: reply.json };
  return { kind: reply && mustLogin(reply.status) ? "login" : "offline" };
}

export async function sendOp(op: Op): Promise<SendResult> {
  const reply = await ask("/api/sheet", "POST", op);
  if (!reply) return { kind: "offline" };
  if (reply.status === 200) return { kind: "saved", ...reply.json };
  if (reply.status === 409) return { kind: "refused", ...reply.json };
  if (mustLogin(reply.status)) return { kind: "login" };
  if (reply.status === 400) {
    const now = await loadCharacter();
    if (now.kind === "loaded") {
      const { version, sheet } = now.loaded;
      return { kind: "refused", reason: "That change couldn't be saved", version, sheet };
    }
  }
  return { kind: "offline" };
}

export async function sendNotes(save: NotesSave): Promise<NotesResult> {
  const reply = await ask("/api/notes", "PUT", save);
  if (!reply) return { kind: "offline" };
  if (reply.status === 200 || reply.status === 409) {
    const { notes, notesVersion: version } = reply.json;
    return { kind: reply.status === 200 ? "saved" : "conflict", notes, version };
  }
  return { kind: mustLogin(reply.status) ? "login" : "offline" };
}
