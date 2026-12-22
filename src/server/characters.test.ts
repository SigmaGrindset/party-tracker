import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, test } from "vitest";
import type { Change, Op, TakeBack } from "@/rules/apply";
import { zoro } from "@/rules/cleric";
import type { Sheet } from "@/rules/sheet";
import { addCharacter, loadCharacter, saveNotes, saveOp } from "./characters";
import { getPool } from "./db";

const me = "zoro@example.com";
const op = (change: Change | TakeBack): Op => ({ ...change, id: randomUUID() });
const notes = (text: string, base: number, tried: string[] = []) => ({ id: randomUUID(), notes: text, base, tried });
const spent = (sheet: Sheet, key: string) => sheet.trackers.find((t) => t.key === key)!.spent;

beforeEach(async () => {
  await getPool().query("delete from characters where owner_email = $1", [me]);
  await addCharacter(me, zoro());
});
afterAll(() => getPool().end());

test("finds the character whatever the capitals, and nobody else's", async () => {
  const loaded = await loadCharacter("Zoro@Example.com");
  expect(loaded).toMatchObject({ version: 1, sheet: zoro(), notes: "", notesVersion: 1 });
  expect(await loadCharacter("someone@example.com")).toBeNull();
});

test("a use is saved", async () => {
  const saved = await saveOp(me, op({ type: "use", key: "s2" }));
  expect(saved).toMatchObject({ saved: true, version: 2 });
  const loaded = await loadCharacter(me);
  expect(loaded!.version).toBe(2);
  expect(spent(loaded!.sheet, "s2")).toBe(2);
});

test("the same tap sent twice counts once", async () => {
  const tap = op({ type: "use", key: "s2" });
  const first = await saveOp(me, tap);
  const second = await saveOp(me, tap);
  expect((await loadCharacter(me))!.recentOps).toEqual([tap.id]);
  expect(second).toEqual(first);
  expect(spent((await loadCharacter(me))!.sheet, "s2")).toBe(2);
});

test("a tap sent again after a whole evening on the other device still counts once", async () => {
  const tap = op({ type: "rest", rest: "long" });
  await saveOp(me, tap);
  for (let i = 0; i < 60; i++) await saveOp(me, op({ type: "rest", rest: "short" }));
  await saveOp(me, op({ type: "use", key: "s2" }));
  await saveOp(me, tap);
  expect(spent((await loadCharacter(me))!.sheet, "s2")).toBe(1);
});

test("taps from two devices at once both count", async () => {
  await Promise.all([saveOp(me, op({ type: "use", key: "s2" })), saveOp(me, op({ type: "use", key: "cd" }))]);
  const loaded = await loadCharacter(me);
  expect([loaded!.version, spent(loaded!.sheet, "s2"), spent(loaded!.sheet, "cd")]).toEqual([3, 2, 1]);
});

test("a refused use changes no numbers and says why", async () => {
  await saveOp(me, op({ type: "use", key: "s1" }));
  const refused = await saveOp(me, op({ type: "use", key: "s1" }));
  // It still counts as a version, so the device that got it wrong can't save an edit on top by accident.
  expect(refused).toMatchObject({ saved: false, reason: "Level 1: none left", version: 3 });
  expect(await loadCharacter(me)).toMatchObject({ version: 3, sheet: refused!.sheet });
  expect(spent(refused!.sheet, "s1")).toBe(4);
});

test("an edit started from old numbers is refused", async () => {
  await saveOp(me, op({ type: "use", key: "s2" }));
  const refused = await saveOp(me, op({ type: "edit", base: 1, sheet: { ...zoro(), level: 9 } }));
  expect(refused).toMatchObject({
    saved: false,
    reason: "These numbers changed on your other device, so I loaded the new ones. Your edit wasn't saved.",
    version: 3,
  });
  expect(refused!.sheet.level).toBe(8);
  expect((await loadCharacter(me))!.sheet.level).toBe(8);
});

test("an edit started from the current numbers is saved", async () => {
  expect(await saveOp(me, op({ type: "edit", base: 1, sheet: { ...zoro(), level: 9 } }))).toMatchObject({ saved: true, version: 2 });
  expect((await loadCharacter(me))!.sheet.level).toBe(9);
});

test("notes save, and an old copy never overwrites newer notes", async () => {
  expect(await saveNotes(me, notes("Aid, 5 hours left", 1))).toEqual({ saved: true, notes: "Aid, 5 hours left", notesVersion: 2 });
  expect(await saveNotes(me, notes("older text", 1))).toEqual({ saved: false, notes: "Aid, 5 hours left", notesVersion: 2 });
  expect((await loadCharacter(me))!.notes).toBe("Aid, 5 hours left");
});

test("notes and numbers don't touch each other", async () => {
  await saveNotes(me, notes("hello", 1));
  expect((await loadCharacter(me))!.version).toBe(1);
  await saveOp(me, op({ type: "rest", rest: "long" }));
  expect(await loadCharacter(me)).toMatchObject({ version: 2, notes: "hello", notesVersion: 2 });
});

test("adding Zoro again keeps the numbers", async () => {
  await saveOp(me, op({ type: "use", key: "s2" }));
  expect(await addCharacter("ZORO@example.com", zoro())).toBe("already there");
  expect(spent((await loadCharacter(me))!.sheet, "s2")).toBe(2);
});

test("someone without a character can't save anything", async () => {
  expect(await saveOp("someone@example.com", op({ type: "use", key: "s2" }))).toBeNull();
  expect(await saveNotes("someone@example.com", notes("hi", 1))).toBeNull();
});

test("the same notes sent twice are saved, not a conflict", async () => {
  await saveNotes(me, notes("Aid, 5 hours left", 1));
  expect(await saveNotes(me, notes("Aid, 5 hours left", 1))).toEqual({ saved: true, notes: "Aid, 5 hours left", notesVersion: 2 });
});

test("newer notes on top of a save that never got its answer", async () => {
  const first = notes("Aid", 1);
  await saveNotes(me, first);
  expect((await loadCharacter(me))!.noteSaves).toEqual([first.id]);
  expect(await saveNotes(me, notes("Aid, Bless", 1, [first.id]))).toMatchObject({ saved: true, notes: "Aid, Bless", notesVersion: 3 });
  expect(await saveNotes(me, first)).toMatchObject({ saved: true, notes: "Aid, Bless", notesVersion: 3 });
});

test("undo takes back what the change really did", async () => {
  await saveOp(me, op({ type: "use", key: "s2" }));
  const before = (await loadCharacter(me))!.sheet;
  const rest = op({ type: "rest", rest: "long" });
  const rested = await saveOp(me, rest);
  expect(rested!.undo).toMatchObject({ type: "adjust", by: { s2: 2 } });
  const undo = op({ type: "undo", of: rest.id });
  expect(await saveOp(me, undo)).toMatchObject({ saved: true, version: 4, sheet: before });
  // Sent twice it counts once, and a second undo of the same change does nothing.
  expect(await saveOp(me, undo)).toMatchObject({ saved: true, version: 4, sheet: before });
  expect(await saveOp(me, op({ type: "undo", of: rest.id }))).toMatchObject({ saved: false, reason: "That can't be undone any more", sheet: before });
});

test("the app gets only the newest ids, however many are kept", async () => {
  const taps = Array.from({ length: 55 }, () => op({ type: "rest", rest: "short" }));
  for (const tap of taps) await saveOp(me, tap);
  expect((await loadCharacter(me))!.recentOps).toEqual(taps.slice(5).map((tap) => tap.id));
});
