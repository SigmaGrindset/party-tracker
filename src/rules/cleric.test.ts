import { expect, test } from "vitest";
import { zoro } from "./cleric";
import { leftOf, maxOf, sheetSchema, type Sheet, type Tracker } from "./sheet";

const row = (sheet: Sheet, key: string) => sheet.trackers.find((t) => t.key === key)!;
const at = (key: string, level: number) => maxOf(row(zoro(), key), level);

test("totals at levels 8 and 9", () => {
  const keys = ["s1", "s2", "s3", "s4", "s5", "hd", "cd", "hp", "st", "ey"];
  expect(keys.map((k) => at(k, 8))).toEqual([4, 3, 3, 2, 0, 8, 2, 2, 3, 1]);
  expect(keys.map((k) => at(k, 9))).toEqual([4, 3, 3, 3, 1, 9, 2, 2, 4, 1]);
});

test("edges of the level table", () => {
  expect([1, 2, 5, 6, 17, 18].map((l) => at("cd", l))).toEqual([0, 1, 1, 2, 2, 3]);
  expect([5, 6, 20].map((l) => at("st", l))).toEqual([0, 3, 6]);
  expect(["s1", "s6", "s7", "s9"].map((k) => at(k, 20))).toEqual([4, 2, 2, 1]);
});

test("Zoro starts with the numbers from the notes", () => {
  const z = zoro();
  const left = (key: string) => leftOf(row(z, key), z.level);
  expect([z.name, z.classLabel, z.level]).toEqual(["Zoro", "cleric, Twilight Domain", 8]);
  expect(["s1", "s2", "s3", "s4", "hd", "cd", "hp", "st", "ey"].map(left)).toEqual([1, 2, 1, 2, 2, 2, 2, 3, 1]);
});

test("a typed total wins over the level table", () => {
  expect(maxOf({ ...row(zoro(), "st"), typed: 5 }, 8)).toBe(5);
});

test("the schema accepts Zoro", () => {
  expect(sheetSchema.parse(zoro())).toEqual(zoro());
});

const withRow = (patch: Partial<Tracker>): Sheet => {
  const z = zoro();
  return { ...z, trackers: z.trackers.map((t) => (t.key === "st" ? { ...t, ...patch } : t)) };
};
const clones = (count: number): Tracker[] =>
  Array.from({ length: count }, (_, i) => ({ ...row(zoro(), "ey"), key: `x${i}`, name: `Row ${i}` }));

test.each<[string, Sheet]>([
  ["level 0", { ...zoro(), level: 0 }],
  ["level 21", { ...zoro(), level: 21 }],
  ["an empty name", withRow({ name: "" })],
  ["a name of only spaces", withRow({ name: "   " })],
  ["a name of 41 characters", withRow({ name: "x".repeat(41) })],
  ["a typed total of 0", withRow({ typed: 0 })],
  ["a typed total of 21", withRow({ typed: 21 })],
  ["a negative spent count", withRow({ spent: -1 })],
  ["a fractional spent count", withRow({ spent: 1.5 })],
  ["no total at all", withRow({ byLevel: null, typed: null })],
  ["a level table that is too short", withRow({ byLevel: [1, 2, 3] })],
  ["two rows with the same name", { ...zoro(), trackers: clones(2).map((t, i) => ({ ...t, name: ["Fly", "fly"][i] })) }],
  ["two rows with the same key", { ...zoro(), trackers: clones(2).map((t) => ({ ...t, key: "x" })) }],
  ["61 rows", { ...zoro(), trackers: clones(61) }],
])("the schema refuses %s", (_, sheet) => {
  expect(sheetSchema.safeParse(sheet).success).toBe(false);
});

test("the schema accepts 60 rows", () => {
  expect(sheetSchema.safeParse({ ...zoro(), trackers: clones(60) }).success).toBe(true);
});
