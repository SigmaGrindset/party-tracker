import { describe, expect, test } from "vitest";
import { applyOp, harnessChoices, restHints, type Change } from "./apply";
import { zoro } from "./cleric";
import { leftOf, opSchema, type Sheet } from "./sheet";

const row = (sheet: Sheet, key: string) => sheet.trackers.find((t) => t.key === key)!;
const left = (sheet: Sheet, ...keys: string[]) => keys.map((k) => leftOf(row(sheet, k), sheet.level));
/** Zoro at a level, with exactly these spent counts and nothing else spent. */
const make = (level: number, spent: Record<string, number> = {}): Sheet => {
  const z = zoro();
  return { ...z, level, trackers: z.trackers.map((t) => ({ ...t, spent: spent[t.key] ?? 0 })) };
};
const without = (sheet: Sheet, ...keys: string[]): Sheet => ({
  ...sheet,
  trackers: sheet.trackers.filter((t) => !keys.includes(t.key)),
});
const ok = (sheet: Sheet, change: Change) => {
  const result = applyOp(sheet, change);
  if (!result.ok) throw new Error(`refused: ${result.reason}`);
  return result;
};
const refused = (reason: string) => ({ ok: false, reason });

describe("Use", () => {
  test("spends one and says what's left", () => {
    const result = ok(zoro(), { type: "use", key: "s1" });
    expect(left(result.sheet, "s1")).toEqual([0]);
    expect(result.message).toBe("Used a level 1 slot, 0 left");
    expect(result.undo).toEqual({ type: "adjust", by: { s1: -1 } });
  });

  test("is refused when nothing is left", () => {
    expect(applyOp(make(8, { s1: 4 }), { type: "use", key: "s1" })).toEqual(refused("Level 1: none left"));
  });

  test("is refused for a row that's gone, and for a row this level doesn't have", () => {
    expect(applyOp(zoro(), { type: "use", key: "nope" })).toEqual(refused("That row isn't there any more"));
    expect(applyOp(zoro(), { type: "use", key: "s5" })).toEqual(refused("Level 5: none left"));
  });

  test("on Harness Divine Power needs a slot to be picked", () => {
    expect(applyOp(zoro(), { type: "use", key: "hp" })).toEqual(refused("Which slot do you want back?"));
  });

  test("never changes the sheet it was given", () => {
    const before = zoro();
    ok(before, { type: "use", key: "s1" });
    ok(before, { type: "rest", rest: "long" });
    expect(before).toEqual(zoro());
  });
});

describe("rests", () => {
  test("a short rest refills only Channel Divinity", () => {
    const result = ok(make(8, { cd: 2, hd: 3, hp: 1, s1: 2, st: 1 }), { type: "rest", rest: "short" });
    expect(left(result.sheet, "cd", "hd", "hp", "s1", "st")).toEqual([2, 5, 1, 2, 2]);
    expect(result.message).toBe("Short rest done");
  });

  test("a long rest refills everything, and half the level in hit dice", () => {
    const result = ok(make(8, { s1: 3, s2: 1, s3: 2, s4: 2, hd: 6, cd: 2, hp: 2, st: 3, ey: 1 }), { type: "rest", rest: "long" });
    expect(left(result.sheet, "s1", "s2", "s3", "s4", "hd", "cd", "hp", "st", "ey")).toEqual([4, 3, 3, 2, 6, 2, 2, 3, 1]);
    expect(result.message).toBe("Long rest done");
  });

  test("a long rest never gives back more hit dice than were spent", () => {
    expect(left(ok(make(8, { hd: 1 }), { type: "rest", rest: "long" }).sheet, "hd")).toEqual([8]);
  });

  test("at level 1 a long rest still gives back one hit die", () => {
    expect(left(ok(make(1, { hd: 1 }), { type: "rest", rest: "long" }).sheet, "hd")).toEqual([1]);
  });

  test("undoing a long rest puts every number back", () => {
    const before = zoro();
    const rested = ok(before, { type: "rest", rest: "long" });
    expect(ok(rested.sheet, rested.undo as Change).sheet).toEqual(before);
  });
});

describe("adjust, which Undo sends", () => {
  test("stops at 0 and at the total, and ignores rows that are gone", () => {
    expect(left(ok(make(8), { type: "adjust", by: { s1: -1, nope: 2 } }).sheet, "s1")).toEqual([4]);
    expect(left(ok(make(8, { s1: 4 }), { type: "adjust", by: { s1: 3 } }).sheet, "s1")).toEqual([0]);
  });
});

describe("Harness Divine Power", () => {
  const harness = (sheet: Sheet, slotKey: string) => applyOp(sheet, { type: "harness", slotKey });

  test("offers only spent slots it can give back", () => {
    const choices = harnessChoices(make(8, { s1: 1, s2: 1, s3: 1 }));
    expect(choices.ok && choices.slots.map((s) => s.key)).toEqual(["s1", "s2"]);
  });

  test.each([[4, 1], [5, 2], [12, 2], [13, 3]])("at level %i gives back slots up to level %i", (level, highest) => {
    const choices = harnessChoices(make(level, { s1: 1, s2: 1, s3: 1, s4: 1 }));
    expect(choices.ok && Math.max(...choices.slots.map((s) => s.slotLevel!))).toBe(highest);
  });

  test("uses one of each and gives the slot back", () => {
    const result = harness(make(8, { s1: 3 }), "s1");
    if (!result.ok) throw new Error(result.reason);
    expect(left(result.sheet, "hp", "cd", "s1")).toEqual([1, 1, 2]);
    expect(result.message).toBe("Used a Channel Divinity and got a level 1 slot back");
    expect(result.undo).toEqual({ type: "adjust", by: { hp: -1, cd: -1, s1: 1 } });
  });

  test.each<[string, Sheet, string, string]>([
    ["no Channel Divinity left", make(8, { cd: 2, s1: 1 }), "s1", "This needs a Channel Divinity, and you have none left"],
    ["Channel Divinity removed", without(make(8, { s1: 1 }), "cd"), "s1", "This needs a Channel Divinity, and you have none left"],
    ["no spent slot", make(8), "s1", "No spent slot it can give back"],
    ["only a level 3 slot spent", make(8, { s3: 1 }), "s3", "No spent slot it can give back"],
    ["a slot that's too high, while a lower one is spent", make(8, { s1: 1, s3: 1 }), "s3", "No spent slot it can give back"],
    ["itself used up", make(8, { hp: 2, s1: 1 }), "s1", "Harness Divine Power: none left"],
  ])("is refused with %s", (_, sheet, slotKey, reason) => {
    expect(harness(sheet, slotKey)).toEqual(refused(reason));
  });

  test("still works after its rows are renamed", () => {
    const sheet = make(8, { s1: 1 });
    const renamed = { ...sheet, trackers: sheet.trackers.map((t) => (t.effect ? { ...t, name: `My ${t.key}` } : t)) };
    expect(harness(renamed, "s1").ok).toBe(true);
  });
});

describe("a saved edit", () => {
  const edit = (before: Sheet, after: Sheet) => ok(before, { type: "edit", base: 1, sheet: after });

  test("to level 9 keeps what's spent", () => {
    const result = edit(zoro(), { ...zoro(), level: 9 });
    expect(left(result.sheet, "hd", "st", "s5", "s1")).toEqual([3, 4, 1, 1]);
    expect(result.message).toBe("Saved");
    expect(result.undo).toEqual({ type: "restore", sheet: zoro() });
  });

  test("caps spent when a total goes down", () => {
    expect(row(edit(zoro(), { ...zoro(), level: 3 }).sheet, "hd").spent).toBe(3);
  });

  test("keeps a typed total when the level changes", () => {
    const typed = { ...zoro(), level: 9, trackers: zoro().trackers.map((t) => (t.key === "st" ? { ...t, typed: 5 } : t)) };
    expect(left(edit(zoro(), typed).sheet, "st")).toEqual([5]);
  });
});

describe("the rest buttons say what they do", () => {
  test("for Zoro", () => {
    expect(restHints(zoro())).toEqual({ short: "Refills Channel Divinity", long: "Refills all, plus 4 hit dice" });
  });

  test("when several rows come back on a short rest", () => {
    const sheet = { ...zoro(), trackers: zoro().trackers.map((t) => (t.key === "st" ? { ...t, refill: "short" as const } : t)) };
    expect(restHints(sheet).short).toBe("Refills 2 things");
  });

  test("when nothing comes back on a short rest or by half", () => {
    expect(restHints(without(zoro(), "cd", "hd"))).toEqual({ short: "Nothing to refill", long: "Refills everything" });
  });
});

describe("what the server accepts", () => {
  const id = "3f1c1a52-9f0e-4c53-9d0e-1c6a3f1f2b11";
  test.each<[string, unknown]>([
    ["use", { id, type: "use", key: "s1" }],
    ["harness", { id, type: "harness", slotKey: "s1" }],
    ["rest", { id, type: "rest", rest: "short" }],
    ["adjust", { id, type: "adjust", by: { s1: -1 } }],
    ["edit", { id, type: "edit", base: 3, sheet: zoro() }],
  ])("%s", (_, op) => expect(opSchema.parse(op)).toEqual(op));

  test.each<[string, unknown]>([
    ["an id that isn't a uuid", { id: "1", type: "use", key: "s1" }],
    ["an unknown type", { id, type: "cheat" }],
    ["an unknown rest", { id, type: "rest", rest: "nap" }],
    ["a fractional adjust", { id, type: "adjust", by: { s1: 0.5 } }],
    ["an edit with a bad sheet", { id, type: "edit", base: 3, sheet: { ...zoro(), level: 99 } }],
  ])("not %s", (_, op) => expect(opSchema.safeParse(op).success).toBe(false));
});
