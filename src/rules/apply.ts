import { proficiency } from "./cleric";
import { leftOf, maxOf, type Sheet, type Tracker } from "./sheet";

export type Change =
  | { type: "use"; key: string }
  | { type: "harness"; slotKey: string }
  | { type: "rest"; rest: "short" | "long" }
  /** Adds to what's spent. Only Undo sends this. */
  | { type: "adjust"; by: Record<string, number> }
  /** base is the version the edit started from. The server checks it. */
  | { type: "edit"; base: number; sheet: Sheet };

/** A change with its own id, so sending it twice counts once. */
export type Op = Change & { id: string };

export type Undo = { type: "adjust"; by: Record<string, number> } | { type: "restore"; sheet: Sheet };

export type Result = { ok: true; sheet: Sheet; message: string; undo: Undo } | { ok: false; reason: string };

const refuse = (reason: string) => ({ ok: false as const, reason });
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

const setSpent = (sheet: Sheet, spent: (t: Tracker) => number): Sheet => ({
  ...sheet,
  trackers: sheet.trackers.map((t) => ({ ...t, spent: clamp(spent(t), 0, maxOf(t, sheet.level)) })),
});

const addSpent = (sheet: Sheet, by: Record<string, number>) => setSpent(sheet, (t) => t.spent + (by[t.key] ?? 0));

const halfLevel = (level: number) => Math.max(1, Math.floor(level / 2));

/** Which slots Harness Divine Power can give back right now, or why it can't be used. */
export function harnessChoices(sheet: Sheet): { ok: true; slots: Tracker[] } | { ok: false; reason: string } {
  const harness = sheet.trackers.find((t) => t.effect === "harness");
  if (!harness) return refuse("That row isn't there any more");
  if (leftOf(harness, sheet.level) <= 0) return refuse(`${harness.name}: none left`);

  const channel = sheet.trackers.find((t) => t.effect === "channel");
  if (!channel || leftOf(channel, sheet.level) <= 0) {
    return refuse("This needs a Channel Divinity, and you have none left");
  }

  const highest = Math.ceil(proficiency(sheet.level) / 2);
  const slots = sheet.trackers.filter((t) => t.slotLevel !== null && t.slotLevel <= highest && t.spent > 0);
  return slots.length ? { ok: true, slots } : refuse("No spent slot it can give back");
}

function spendOne(sheet: Sheet, key: string): Result {
  const row = sheet.trackers.find((t) => t.key === key);
  if (!row) return refuse("That row isn't there any more");
  if (row.effect === "harness") {
    const choices = harnessChoices(sheet);
    return refuse(choices.ok ? "Which slot do you want back?" : choices.reason);
  }
  const left = leftOf(row, sheet.level);
  if (left <= 0) return refuse(`${row.name}: none left`);
  return {
    ok: true,
    sheet: addSpent(sheet, { [key]: 1 }),
    message: `Used ${row.spentAs}, ${left - 1} left`,
    undo: { type: "adjust", by: { [key]: -1 } },
  };
}

function spendHarness(sheet: Sheet, slotKey: string): Result {
  const choices = harnessChoices(sheet);
  if (!choices.ok) return choices;
  const slot = choices.slots.find((t) => t.key === slotKey);
  if (!slot) return refuse("No spent slot it can give back");
  const harness = sheet.trackers.find((t) => t.effect === "harness")!;
  const channel = sheet.trackers.find((t) => t.effect === "channel")!;
  return {
    ok: true,
    sheet: addSpent(sheet, { [harness.key]: 1, [channel.key]: 1, [slotKey]: -1 }),
    message: `Used ${channel.spentAs} and got ${slot.spentAs} back`,
    undo: { type: "adjust", by: { [harness.key]: -1, [channel.key]: -1, [slotKey]: 1 } },
  };
}

function takeRest(sheet: Sheet, rest: "short" | "long"): Result {
  const rested = setSpent(sheet, (t) => {
    if (rest === "short") return t.refill === "short" ? 0 : t.spent;
    return t.refill === "half" ? t.spent - halfLevel(sheet.level) : 0;
  });
  const by: Record<string, number> = {};
  sheet.trackers.forEach((t, i) => {
    const givenBack = t.spent - rested.trackers[i].spent;
    if (givenBack) by[t.key] = givenBack;
  });
  return { ok: true, sheet: rested, message: rest === "short" ? "Short rest done" : "Long rest done", undo: { type: "adjust", by } };
}

/** Every rule of the tracker. Runs in the browser for an instant answer and on the server for the real one. */
export function applyOp(sheet: Sheet, change: Change): Result {
  switch (change.type) {
    case "use":
      return spendOne(sheet, change.key);
    case "harness":
      return spendHarness(sheet, change.slotKey);
    case "rest":
      return takeRest(sheet, change.rest);
    case "adjust": {
      const back = Object.fromEntries(Object.entries(change.by).map(([key, n]) => [key, -n]));
      return { ok: true, sheet: addSpent(sheet, change.by), message: "Undone", undo: { type: "adjust", by: back } };
    }
    case "edit":
      return { ok: true, sheet: setSpent(change.sheet, (t) => t.spent), message: "Saved", undo: { type: "restore", sheet } };
  }
}

/** The small print on the rest buttons. */
export function restHints(sheet: Sheet): { short: string; long: string } {
  const shown = sheet.trackers.filter((t) => maxOf(t, sheet.level) > 0);
  const short = shown.filter((t) => t.refill === "short");
  const half = shown.filter((t) => t.refill === "half");
  return {
    short: short.length === 0 ? "Nothing to refill" : `Refills ${short.length === 1 ? short[0].name : `${short.length} things`}`,
    long:
      half.length === 0
        ? "Refills everything"
        : half.length === 1
          ? `Refills all, plus ${halfLevel(sheet.level)} ${half[0].name.toLowerCase()}`
          : `Refills all, but ${half.length} by half`,
  };
}
