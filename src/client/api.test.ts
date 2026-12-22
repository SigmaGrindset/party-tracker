import { afterEach, expect, test, vi } from "vitest";
import type { Op } from "@/rules/apply";
import { zoro } from "@/rules/cleric";
import { loadCharacter, sendNotes, sendOp } from "./api";

const op: Op = { id: "3f1c1a52-9f0e-4c53-9d0e-1c6a3f1f2b11", type: "use", key: "s1" };
const sheet = zoro();
const loaded = { id: "c1", version: 7, sheet, notes: "", notesVersion: 1, recentOps: [], noteSaves: [] };

/** Answers each request in turn. "down" is a network failure. */
function answers(...replies: ([number, unknown] | "down")[]) {
  const fake = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => {
    const next = replies.shift()!;
    if (next === "down") throw new TypeError("Failed to fetch");
    return new Response(typeof next[1] === "string" ? next[1] : JSON.stringify(next[1]), { status: next[0] });
  });
  vi.stubGlobal("fetch", fake);
  return fake;
}
afterEach(() => vi.unstubAllGlobals());

test("a saved change", async () => {
  const fake = answers([200, { version: 2, sheet }]);
  expect(await sendOp(op)).toEqual({ kind: "saved", version: 2, sheet });
  const [url, init] = fake.mock.calls[0];
  expect([url, init!.method, JSON.parse(init!.body as string)]).toEqual(["/api/sheet", "POST", op]);
  // Lets the save finish when the phone is locked or the tab closes.
  expect(init!.keepalive).toBe(true);
});

test("a refused change", async () => {
  answers([409, { reason: "Level 1: none left", version: 5, sheet }]);
  expect(await sendOp(op)).toEqual({ kind: "refused", reason: "Level 1: none left", version: 5, sheet });
});

test.each<[string, [number, unknown] | "down", string]>([
  ["no connection", "down", "offline"],
  ["a server error", [500, "oops"], "offline"],
  ["a page instead of an answer, like hotel wifi shows", [200, "<html>"], "offline"],
  ["logged out", [401, {}], "login"],
  ["an account without this character", [403, {}], "login"],
])("%s", async (_, reply, kind) => {
  answers(reply);
  expect(await sendOp(op)).toEqual({ kind });
});

test("a change the server can't read is dropped, so it doesn't block the ones after it", async () => {
  answers([400, {}], [200, loaded]);
  expect(await sendOp(op)).toEqual({ kind: "refused", reason: "That change couldn't be saved", version: 7, sheet });
  answers([400, {}], "down");
  expect(await sendOp(op)).toEqual({ kind: "offline" });
});

test("loading", async () => {
  answers([200, loaded], [401, {}], [403, {}], [500, {}], "down", [200, "<html>"]);
  expect(await loadCharacter()).toEqual({ kind: "loaded", loaded });
  const kinds = [];
  for (let i = 0; i < 5; i++) kinds.push((await loadCharacter()).kind);
  expect(kinds).toEqual(["login", "login", "offline", "offline", "offline"]);
});

test("notes", async () => {
  const save = { id: op.id, notes: "mine", base: 1, tried: [op.id] };
  const fake = answers([200, { notes: "mine", notesVersion: 2 }], [409, { notes: "theirs", notesVersion: 3 }], [401, {}], "down");
  expect(await sendNotes(save)).toEqual({ kind: "saved", notes: "mine", version: 2 });
  expect(await sendNotes(save)).toEqual({ kind: "conflict", notes: "theirs", version: 3 });
  expect(await sendNotes(save)).toEqual({ kind: "login" });
  expect(await sendNotes(save)).toEqual({ kind: "offline" });
  expect(JSON.parse(fake.mock.calls[0][1]!.body as string)).toEqual(save);
});

test("very long notes are still sent, since browsers block big saves that outlive the page", async () => {
  const fake = answers([200, { notes: "", notesVersion: 2 }]);
  await sendNotes({ id: op.id, notes: "š".repeat(40_000), base: 1, tried: [] });
  expect(fake.mock.calls[0][1]!.keepalive).toBe(false);
});
