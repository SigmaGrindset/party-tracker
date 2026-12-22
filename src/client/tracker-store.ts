import { z } from "zod";
import { applyOp, type Change, type Op, type Result, type TakeBack, type Undo } from "@/rules/apply";
import { applyTo, type Done, type Numbers } from "@/rules/saving";
import { opSchema, type Loaded, type Sheet } from "@/rules/sheet";

/** old: the newest numbers couldn't be loaded, so these may be out of date. */
export type SaveState = "saved" | "saving" | "offline" | "old" | "login";

export type SendResult =
  | { kind: "saved" | "refused"; reason?: string; version: number; sheet: Sheet; undo?: Undo }
  | { kind: "offline" }
  | { kind: "login" };

export type LoadResult = { kind: "loaded"; loaded: Loaded } | { kind: "offline" } | { kind: "login" };

export interface Snapshot {
  sheet: Sheet;
  /** The version these numbers will have once everything waiting is saved. */
  version: number;
  saveState: SaveState;
  message: string;
}

export type SafeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

interface Deps {
  send(op: Op): Promise<SendResult>;
  load(): Promise<LoadResult>;
  storage: SafeStorage;
  isVisible(): boolean;
}

export const FIRST_RETRY = 3_000;
export const LONGEST_RETRY = 30_000;
const LOGIN_TO_SAVE = "Log in again to save";
const LOGIN_TO_LOAD = "Log in again to see the newest numbers";

/**
 * The tracker on this device. Taps show at once and wait in a queue until the server has them.
 * What you see is the last numbers from the server with the waiting changes on top.
 */
export class TrackerStore {
  /** From the server. done holds only this device's changes, so Undo never offers the other one's. */
  private confirmed: Numbers & { version: number };
  private waiting: Op[];
  /** The confirmed numbers with the waiting changes on top. */
  private now!: Numbers;
  private sendState: "saving" | "offline" | "login" = "saving";
  private loadState: "new" | "old" | "login" = "new";
  private message = "";
  private snapshot: Snapshot;
  private readonly first: Snapshot;
  private readonly listeners = new Set<() => void>();
  private readonly key: string;
  /** Every change this tab has had in its queue. Another tab may keep its own in the same storage. */
  private readonly mine: Set<string>;
  private readonly refused = new Set<string>();
  private sending: Promise<void> | null = null;
  private refreshing: Promise<void> | null = null;
  private sendTimer: ReturnType<typeof setTimeout> | undefined;
  private loadTimer: ReturnType<typeof setTimeout> | undefined;
  private sendAgainIn = FIRST_RETRY;
  private loadAgainIn = FIRST_RETRY;
  /** Goes up with every change here, so an answer to an older question can be ignored. */
  private changes = 0;

  constructor(start: Loaded, private readonly deps: Deps) {
    this.key = `tracker-outbox:${start.id}`;
    this.confirmed = { sheet: start.sheet, version: start.version, done: [] };
    this.first = { sheet: start.sheet, version: start.version, saveState: "saved", message: "" };
    const stored = this.readWaiting();
    this.mine = new Set(stored.map((op) => op.id));
    this.waiting = stored.filter((op) => !start.recentOps.includes(op.id));
    this.snapshot = this.makeSnapshot();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): Snapshot => this.snapshot;

  /** What the server drew, before this device's waiting changes are known. */
  getServerSnapshot = (): Snapshot => this.first;

  say(message: string): void {
    this.message = message;
    this.emit();
  }

  run(change: Change): Result {
    const result = applyOp(this.now.sheet, change);
    if (result.ok) this.queue(change, result.message);
    else this.say(result.reason);
    return result;
  }

  undo(): void {
    const last = this.now.done.at(-1);
    if (last) this.queue({ type: "undo", of: last.id }, "Undone");
    else this.say("Nothing to undo");
  }

  /** Sends what's waiting, then loads the newest numbers. */
  refresh(): Promise<void> {
    this.refreshing ??= this.sendThenLoad().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private queue(change: Change | TakeBack, message: string): void {
    const op: Op = { ...change, id: crypto.randomUUID() };
    this.waiting.push(op);
    this.mine.add(op.id);
    this.changes++;
    this.message = message;
    this.writeWaiting();
    this.emit();
    void this.flush();
  }

  private flush(): Promise<void> {
    this.sending ??= this.sendAll().finally(() => {
      this.sending = null;
    });
    return this.sending;
  }

  private async sendAll(): Promise<void> {
    if (!this.waiting.length) return;
    clearTimeout(this.sendTimer);
    while (this.waiting.length) {
      const op = this.waiting[0];
      const result = await this.deps.send(op);
      if (result.kind === "offline") {
        this.sendState = "offline";
        this.sendTimer = setTimeout(() => void this.flush(), this.sendAgainIn);
        this.sendAgainIn = Math.min(this.sendAgainIn * 2, LONGEST_RETRY);
        return this.emit();
      }
      if (result.kind === "login") {
        this.sendState = "login";
        return this.say(LOGIN_TO_SAVE);
      }
      this.accept(op, result);
    }
    this.sendAgainIn = FIRST_RETRY;
    this.sendState = "saving";
    if (this.message === LOGIN_TO_SAVE) this.message = "";
    this.emit();
    // The connection is back, so what couldn't be loaded before can be loaded now.
    if (this.loadState === "old") void this.refresh();
  }

  private accept(op: Op, result: Extract<SendResult, { version: number }>): void {
    this.waiting.shift();
    this.changes++;
    this.writeWaiting();

    let { done } = this.confirmed;
    // Whatever the server said to an undo, there's nothing more to take back.
    if (op.type === "undo") done = done.filter((entry) => entry.id !== op.of);
    if (result.kind === "saved" && result.undo) done = [...done, { id: op.id, undo: result.undo }];
    if (result.version !== this.confirmed.version + 1) done = withoutEdits(done);
    this.confirmed = { sheet: result.sheet, version: result.version, done };

    if (result.kind === "refused") {
      this.refused.add(op.id);
      // Undoing something that was refused does nothing, and why that was refused is what matters.
      if (op.type !== "undo" || !this.refused.has(op.of)) this.message = result.reason ?? "";
    }
    this.emit();
  }

  private async sendThenLoad(): Promise<void> {
    clearTimeout(this.loadTimer);
    await this.flush();
    if (this.waiting.length) return;
    const before = this.changes;
    const result = await this.deps.load();
    if (result.kind === "login") {
      this.loadState = "login";
      return this.say(LOGIN_TO_LOAD);
    }
    if (result.kind === "offline") {
      this.loadState = "old";
      this.loadLater();
      return this.emit();
    }
    if (before !== this.changes) {
      // These numbers are from before the last tap.
      if (this.loadState === "old") this.loadLater();
      return;
    }
    const { sheet, version } = result.loaded;
    const done = version === this.confirmed.version ? this.confirmed.done : withoutEdits(this.confirmed.done);
    this.confirmed = { sheet, version, done };
    this.loadState = "new";
    this.loadAgainIn = FIRST_RETRY;
    if (this.message === LOGIN_TO_LOAD) this.message = "";
    this.emit();
  }

  /** Not while the page is hidden: coming back to it loads the numbers anyway. */
  private loadLater(): void {
    clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => {
      if (this.deps.isVisible()) void this.refresh();
    }, this.loadAgainIn);
    this.loadAgainIn = Math.min(this.loadAgainIn * 2, LONGEST_RETRY);
  }

  private makeSnapshot(): Snapshot {
    this.now = this.waiting.reduce<Numbers>((now, op) => {
      const result = applyTo(now, op);
      return result.ok ? result : now;
    }, this.confirmed);
    const idle = this.loadState === "new" ? "saved" : this.loadState;
    return {
      sheet: this.now.sheet,
      version: this.confirmed.version + this.waiting.length,
      saveState: this.waiting.length ? this.sendState : idle,
      message: this.message,
    };
  }

  private emit(): void {
    this.snapshot = this.makeSnapshot();
    this.listeners.forEach((listener) => listener());
  }

  // Storage can be full, blocked or edited by hand. The tracker works without it.
  private readWaiting(): Op[] {
    try {
      return z.array(opSchema).parse(JSON.parse(this.deps.storage.getItem(this.key) ?? "[]"));
    } catch {
      return [];
    }
  }

  private writeWaiting(): void {
    const all = [...this.readWaiting().filter((op) => !this.mine.has(op.id)), ...this.waiting];
    try {
      if (all.length) this.deps.storage.setItem(this.key, JSON.stringify(all));
      else this.deps.storage.removeItem(this.key);
    } catch {}
  }
}

/** The other device changed something. Putting an old sheet back would wipe that, so those undos go. */
function withoutEdits(done: Done[]): Done[] {
  return done.slice(done.map((entry) => entry.undo.type).lastIndexOf("restore") + 1);
}
