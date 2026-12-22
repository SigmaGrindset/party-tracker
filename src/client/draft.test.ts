import { describe, expect, test } from "vitest";
import { applyOp } from "@/rules/apply";
import { zoro } from "@/rules/cleric";
import { leftOf, maxOf, sheetSchema, type Sheet } from "@/rules/sheet";
import { add, remove, rename, setLeft, setLevel, setRefill, setTotal } from "./draft";

const row = (sheet: Sheet, key: string) => sheet.trackers.find((t) => t.key === key)!;
const show = (sheet: Sheet, key: string) => `${leftOf(row(sheet, key), sheet.level)} of ${maxOf(row(sheet, key), sheet.level)}`;
const ok = (result: Sheet | { error: string }) => {
  if ("error" in result) throw new Error(result.error);
  return result;
};

describe("level", () => {
  test("going to level 9 gives one more hit die and the level 5 slot, and keeps what's spent", () => {
    const sheet = setLevel(zoro(), 9);
    expect(["hd", "s1", "s4", "s5", "st"].map((key) => show(sheet, key))).toEqual(["3 of 9", "1 of 4", "3 of 3", "1 of 1", "4 of 4"]);
  });
  test.each([[0, 1], [21, 20], [12, 12]])("%i becomes %i", (typed, level) => {
    expect(setLevel(zoro(), typed).level).toBe(level);
  });
  test("tapping the level down and up again changes nothing", () => {
    expect(setLevel(setLevel(zoro(), 1), 8)).toEqual(zoro());
  });
  test("at a lower level it never shows less than none left", () => {
    expect(show(setLevel(zoro(), 2), "hd")).toBe("0 of 2");
  });
});

describe("left and total", () => {
  test.each([[3, "3 of 4"], [-1, "0 of 4"], [9, "4 of 4"]])("%i left shows %s", (left, shown) => {
    expect(show(setLeft(zoro(), "s1", left), "s1")).toBe(shown);
  });
  test("after a lower total, left counts from the new total", () => {
    expect(show(setLeft(setTotal(zoro(), "hd", 3), "hd", 1), "hd")).toBe("1 of 3");
  });
  test.each([[0, 1], [21, 20], [6, 6]])("a total of %i becomes %i", (typed, total) => {
    expect(maxOf(row(setTotal(zoro(), "st", typed), "st"), 8)).toBe(total);
  });
  test("a total you typed stays when the level changes", () => {
    expect(show(setLevel(setTotal(zoro(), "st", 5), 9), "st")).toBe("5 of 5");
  });
});

describe("rows", () => {
  test("renaming also changes what messages call it", () => {
    const sheet = ok(rename(zoro(), "ey", "  Night eyes "));
    expect(row(sheet, "ey").name).toBe("Night eyes");
    expect(applyOp(sheet, { type: "use", key: "ey" })).toMatchObject({ message: "Used Night eyes, 0 left" });
  });
  test("leaving the name as it was changes nothing, not even the messages", () => {
    expect(rename(zoro(), "s1", "Level 1")).toEqual(zoro());
  });
  test("a row can change its own capitals", () => {
    expect(row(ok(rename(zoro(), "ey", "EYES of night")), "ey").name).toBe("EYES of night");
  });
  test.each([["", "Enter a name first"], ["   ", "Enter a name first"], ["hit DICE", "hit DICE is already on the list"]])(
    "%j isn't a name you can give",
    (name, error) => {
      expect(rename(zoro(), "ey", name)).toEqual({ error });
      expect(add(zoro(), { name, uses: 1, refill: "long" })).toEqual({ error });
    },
  );
  test("comes back on", () => expect(row(setRefill(zoro(), "st", "short"), "st").refill).toBe("short"));
  test("remove", () => expect(remove(zoro(), "cd").trackers.map((t) => t.key)).not.toContain("cd"));
  test("adding", () => {
    const once = ok(add(zoro(), { name: " Staff charges ", uses: 7, refill: "short" }));
    const twice = ok(add(once, { name: "Luck", uses: 99, refill: "long" }));
    const [staff, luck] = twice.trackers.slice(-2);
    expect(staff).toMatchObject({ name: "Staff charges", spentAs: "Staff charges", group: "other", pip: "star", icon: "any", typed: 7, spent: 0, refill: "short" });
    expect(luck.typed).toBe(20);
    expect(new Set(twice.trackers.map((t) => t.key)).size).toBe(twice.trackers.length);
    expect(sheetSchema.safeParse(twice).success).toBe(true);
  });
  test("there's a limit, so the server never refuses a save", () => {
    let sheet: Sheet = { ...zoro(), trackers: [] };
    for (let i = 0; i < 60; i++) sheet = ok(add(sheet, { name: `Row ${i}`, uses: 1, refill: "long" }));
    expect(sheetSchema.safeParse(sheet).success).toBe(true);
    expect(add(sheet, { name: "One more", uses: 1, refill: "long" })).toEqual({ error: "The list is full. Remove something first" });
  });
});

test("nothing changes the sheet it was given", () => {
  const sheet = zoro();
  setLevel(sheet, 3);
  setLeft(sheet, "s1", 0);
  setTotal(sheet, "s1", 9);
  rename(sheet, "s1", "First");
  setRefill(sheet, "s1", "short");
  remove(sheet, "s1");
  add(sheet, { name: "New", uses: 1, refill: "long" });
  expect(sheet).toEqual(zoro());
});
