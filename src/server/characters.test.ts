import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, test } from "vitest";
import type { Change, Op } from "@/rules/apply";
import { zoro } from "@/rules/cleric";
import type { Sheet } from "@/rules/sheet";
import { addCharacter, loadCharacter, saveNotes, saveOp } from "./characters";
import { getPool } from "./db";

const me = "zoro@example.com";
const op = (change: Change): Op => ({ ...change, id: randomUUID() });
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

test("taps from two devices at once both count", async () => {
  await Promise.all([saveOp(me, op({ type: "use", key: "s2" })), saveOp(me, op({ type: "use", key: "cd" }))]);
  const loaded = await loadCharacter(me);
  expect([loaded!.version, spent(loaded!.sheet, "s2"), spent(loaded!.sheet, "cd")]).toEqual([3, 2, 1]);
});

test("a refused use changes nothing and says why", async () => {
  await saveOp(me, op({ type: "use", key: "s1" }));
  const refused = await saveOp(me, op({ type: "use", key: "s1" }));
  expect(refused).toMatchObject({ saved: false, reason: "Level 1: none left", version: 2 });
  expect((await loadCharacter(me))!.version).toBe(2);
});

test("an edit started from old numbers is refused", async () => {
  await saveOp(me, op({ type: "use", key: "s2" }));
  const refused = await saveOp(me, op({ type: "edit", base: 1, sheet: { ...zoro(), level: 9 } }));
  expect(refused).toMatchObject({
    saved: false,
    reason: "These numbers changed on your other device, so I loaded the new ones. Your edit wasn't saved.",
    version: 2,
  });
  expect(refused!.sheet.level).toBe(8);
  expect((await loadCharacter(me))!.sheet.level).toBe(8);
});

test("an edit started from the current numbers is saved", async () => {
  expect(await saveOp(me, op({ type: "edit", base: 1, sheet: { ...zoro(), level: 9 } }))).toMatchObject({ saved: true, version: 2 });
  expect((await loadCharacter(me))!.sheet.level).toBe(9);
});

test("notes save, and an old copy never overwrites newer notes", async () => {
  expect(await saveNotes(me, "Aid, 5 hours left", 1)).toEqual({ saved: true, notes: "Aid, 5 hours left", notesVersion: 2 });
  expect(await saveNotes(me, "older text", 1)).toEqual({ saved: false, notes: "Aid, 5 hours left", notesVersion: 2 });
  expect((await loadCharacter(me))!.notes).toBe("Aid, 5 hours left");
});

test("notes and numbers don't touch each other", async () => {
  await saveNotes(me, "hello", 1);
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
  expect(await saveNotes("someone@example.com", "hi", 1)).toBeNull();
});

test("the same notes sent twice are saved, not a conflict", async () => {
  await saveNotes(me, "Aid, 5 hours left", 1);
  expect(await saveNotes(me, "Aid, 5 hours left", 1)).toEqual({ saved: true, notes: "Aid, 5 hours left", notesVersion: 2 });
});
