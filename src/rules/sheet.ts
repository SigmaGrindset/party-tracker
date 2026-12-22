import { z } from "zod";
import type { Op } from "./apply";

export type Refill = "short" | "long" | "half";

export interface Tracker {
  key: string;
  name: string;
  group: "slot" | "main" | "other";
  slotLevel: number | null;
  effect: "channel" | "harness" | null;
  /** Totals for character levels 1 to 20. */
  byLevel: number[] | null;
  /** A total the player typed. It wins over byLevel. */
  typed: number | null;
  refill: Refill;
  spent: number;
  pip: "moon" | "die" | "sun" | "star";
  icon: "harness" | "steps" | "eyes" | "any";
  /** How messages name one use, like "a level 1 slot". */
  spentAs: string;
}

export interface Sheet {
  name: string;
  classLabel: string;
  level: number;
  trackers: Tracker[];
}

/** A character as the server sends it. */
export interface Loaded {
  id: string;
  version: number;
  sheet: Sheet;
  notes: string;
  notesVersion: number;
  /** Ids of the newest saved changes, so a device knows which of its waiting ones already arrived. */
  recentOps: string[];
  /** The same for the notes. */
  noteSaves: string[];
}

export const MAX_LEVEL = 20;
export const MAX_TOTAL = 20;
export const MAX_NAME = 40;
export const MAX_ROWS = 60;

export const maxOf = (t: Tracker, level: number): number => t.typed ?? t.byLevel?.[level - 1] ?? 0;
export const leftOf = (t: Tracker, level: number): number => Math.max(0, maxOf(t, level) - t.spent);

const name = z.string().max(MAX_NAME).refine((s) => s.trim() !== "");
const total = z.number().int().min(0).max(99);

const trackerSchema = z
  .object({
    key: z.string().min(1).max(MAX_NAME),
    name,
    group: z.enum(["slot", "main", "other"]),
    slotLevel: z.number().int().min(1).max(9).nullable(),
    effect: z.enum(["channel", "harness"]).nullable(),
    byLevel: z.array(total).length(MAX_LEVEL).nullable(),
    typed: z.number().int().min(1).max(MAX_TOTAL).nullable(),
    refill: z.enum(["short", "long", "half"]),
    spent: total,
    pip: z.enum(["moon", "die", "sun", "star"]),
    icon: z.enum(["harness", "steps", "eyes", "any"]),
    spentAs: z.string().min(1).max(60),
  })
  .refine((t) => t.byLevel !== null || t.typed !== null);

const noRepeats = (values: string[]) => new Set(values).size === values.length;

export const sheetSchema: z.ZodType<Sheet> = z.object({
  name,
  classLabel: z.string().max(80),
  level: z.number().int().min(1).max(MAX_LEVEL),
  trackers: z
    .array(trackerSchema)
    .max(MAX_ROWS)
    .refine((rows) => noRepeats(rows.map((t) => t.key)) && noRepeats(rows.map((t) => t.name.toLowerCase()))),
});

const key = z.string().min(1).max(MAX_NAME);
const id = z.uuid();

export const opSchema: z.ZodType<Op> = z.discriminatedUnion("type", [
  z.object({ id, type: z.literal("use"), key }),
  z.object({ id, type: z.literal("harness"), slotKey: key }),
  z.object({ id, type: z.literal("rest"), rest: z.enum(["short", "long"]) }),
  z.object({ id, type: z.literal("edit"), base: z.number().int().min(1), sheet: sheetSchema }),
  z.object({ id, type: z.literal("undo"), of: id }),
]);
