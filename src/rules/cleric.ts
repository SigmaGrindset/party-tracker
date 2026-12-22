import type { Sheet, Tracker } from "./sheet";

const LEVELS = Array.from({ length: 20 }, (_, i) => i + 1);

/** Spell slots for character levels 1 to 20. Each digit is one slot level. */
const SLOTS = [
  "2", "3", "42", "43", "432", "433", "4331", "4332", "43331", "43332",
  "433321", "433321", "4333211", "4333211", "43332111", "43332111", "433321111", "433331111", "433332111", "433332211",
];

export const proficiency = (level: number): number => 2 + Math.floor((level - 1) / 4);
const channelDivinity = (level: number) => (level < 2 ? 0 : level < 6 ? 1 : level < 18 ? 2 : 3);

type Row = Pick<Tracker, "key" | "name" | "group" | "refill" | "pip" | "spentAs"> & Partial<Tracker>;
const row = (total: (level: number) => number, fields: Row): Tracker => ({
  slotLevel: null,
  effect: null,
  typed: null,
  spent: 0,
  icon: "any",
  ...fields,
  byLevel: LEVELS.map(total),
});

const slot = (slotLevel: number, spent: number): Tracker =>
  row((level) => Number(SLOTS[level - 1][slotLevel - 1] ?? 0), {
    key: `s${slotLevel}`,
    name: `Level ${slotLevel}`,
    group: "slot",
    refill: "long",
    pip: "moon",
    spentAs: `a level ${slotLevel} slot`,
    slotLevel,
    spent,
  });

/** Zoro at level 8, with the numbers from the player's notes. */
export function zoro(): Sheet {
  return {
    name: "Zoro",
    classLabel: "cleric, Twilight Domain",
    level: 8,
    trackers: [
      ...[3, 1, 2, 0, 0, 0, 0, 0, 0].map((spent, i) => slot(i + 1, spent)),
      row(channelDivinity, {
        key: "cd", name: "Channel Divinity", group: "main", refill: "short", pip: "sun", spentAs: "a Channel Divinity", effect: "channel",
      }),
      row((level) => level, {
        key: "hd", name: "Hit dice", group: "main", refill: "half", pip: "die", spentAs: "a hit die", spent: 6,
      }),
      row(channelDivinity, {
        key: "hp", name: "Harness Divine Power", group: "other", refill: "long", pip: "star", spentAs: "Harness Divine Power", effect: "harness", icon: "harness",
      }),
      row((level) => (level < 6 ? 0 : proficiency(level)), {
        key: "st", name: "Steps of Night", group: "other", refill: "long", pip: "star", spentAs: "Steps of Night", icon: "steps",
      }),
      row(() => 1, {
        key: "ey", name: "Eyes of Night", group: "other", refill: "long", pip: "star", spentAs: "Eyes of Night", icon: "eyes",
      }),
    ],
  };
}
