import { maxOf, MAX_LEVEL, MAX_NAME, MAX_ROWS, MAX_TOTAL, type Refill, type Sheet, type Tracker } from "@/rules/sheet";

// The steps of an edit. Each returns a new sheet, and nothing is saved until the player presses Save.

export type NewRow = { name: string; uses: number; refill: Refill };
type Changed = Sheet | { error: string };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

const change = (sheet: Sheet, key: string, update: (t: Tracker) => Partial<Tracker>): Sheet => ({
  ...sheet,
  trackers: sheet.trackers.map((t) => (t.key === key ? { ...t, ...update(t) } : t)),
});

/** What's wrong with a name, or null. key is the row that wants it. */
function nameProblem(sheet: Sheet, name: string, key?: string): string | null {
  if (!name) return "Enter a name first";
  const taken = sheet.trackers.some((t) => t.key !== key && t.name.toLowerCase() === name.toLowerCase());
  return taken ? `${name} is already on the list` : null;
}

const tidy = (name: string) => name.trim().slice(0, MAX_NAME).trim();

export const setLevel = (sheet: Sheet, level: number): Sheet => ({ ...sheet, level: clamp(level, 1, MAX_LEVEL) });

export const setLeft = (sheet: Sheet, key: string, left: number): Sheet =>
  change(sheet, key, (t) => {
    const max = maxOf(t, sheet.level);
    return { spent: max - clamp(left, 0, max) };
  });

export const setTotal = (sheet: Sheet, key: string, total: number): Sheet =>
  change(sheet, key, () => ({ typed: clamp(total, 1, MAX_TOTAL) }));

export const setRefill = (sheet: Sheet, key: string, refill: Refill): Sheet => change(sheet, key, () => ({ refill }));

export const remove = (sheet: Sheet, key: string): Sheet => ({
  ...sheet,
  trackers: sheet.trackers.filter((t) => t.key !== key),
});

export function rename(sheet: Sheet, key: string, typed: string): Changed {
  const name = tidy(typed);
  const error = nameProblem(sheet, name, key);
  if (error) return { error };
  return change(sheet, key, (t) => (t.name === name ? {} : { name, spentAs: name }));
}

export function add(sheet: Sheet, row: NewRow): Changed {
  const name = tidy(row.name);
  const error = nameProblem(sheet, name) ?? (sheet.trackers.length >= MAX_ROWS ? "The list is full. Remove something first" : null);
  if (error) return { error };
  const added: Tracker = {
    key: crypto.randomUUID(),
    name,
    group: "other",
    slotLevel: null,
    effect: null,
    byLevel: null,
    typed: clamp(row.uses, 1, MAX_TOTAL),
    refill: row.refill,
    spent: 0,
    pip: "star",
    icon: "any",
    spentAs: name,
  };
  return { ...sheet, trackers: [...sheet.trackers, added] };
}

