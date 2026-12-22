import { z } from "zod";
import { applyOp, type Change, type Op, type Result, type Undo } from "@/rules/apply";
import { opSchema, type Loaded, type Sheet } from "@/rules/sheet";

export type SaveState = "saved" | "saving" | "offline" | "login";

export type SendResult =
  | { kind: "saved" | "refused"; reason?: string; version: number; sheet: Sheet }
  | { kind: "offline" }
  | { kind: "login" };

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
  load(): Promise<Loaded | null>;
  storage: SafeStorage;
}

export const FIRST_RETRY = 3_000;
export const LONGEST_RETRY = 30_000;
const LOGIN_MESSAGE = "Log in again to save";

/**
 * The tracker on this device. Taps show at once and wait in a queue until the server has them.
 * What you see is the last numbers from the server with the waiting changes on top.
 */
export class TrackerStore {
  private confirmed: { sheet: Sheet; version: number };
  private waiting: Op[];
  private undos: { opId: string; undo: Undo }[] = [];
  private saveState: SaveState;
  private message = "";
  private snapshot: Snapshot;
  private readonly first: Snapshot;
  private readonly listeners = new Set<() => void>();
  private readonly key: string;
  private sending: Promise<void> | null = null;
  private refreshing: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private retryIn = FIRST_RETRY;
  /** Goes up with every change here, so an answer to an older question can be ignored. */
  private changes = 0;

  constructor(start: Loaded, private readonly deps: Deps) {
    this.key = `tracker-outbox:${start.id}`;
    this.confirmed = { sheet: start.sheet, version: start.version };
    this.first = { ...this.confirmed, saveState: "saved", message: "" };
    this.waiting = this.readWaiting().filter((op) => !start.recentOps.includes(op.id));
    this.saveState = this.waiting.length ? "saving" : "saved";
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
    const result = applyOp(this.snapshot.sheet, change);
    if (!result.ok) {
      this.say(result.reason);
      return result;
    }
    const id = this.queue(change, result.message);
    this.undos.push({ opId: id, undo: result.undo });
    return result;
  }

  undo(): void {
    const last = this.undos.pop();
    if (!last) return this.say("Nothing to undo");
    const change: Change =
      last.undo.type === "adjust" ? last.undo : { type: "edit", base: this.snapshot.version, sheet: last.undo.sheet };
    this.queue(change, "Undone");
  }

  /** Sends what's waiting, then loads the newest numbers. */
  refresh(): Promise<void> {
    this.refreshing ??= this.sendThenLoad().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private queue(change: Change, message: string): string {
    const op: Op = { ...change, id: crypto.randomUUID() };
    this.waiting.push(op);
    this.changes++;
    this.message = message;
    if (this.saveState === "saved") this.saveState = "saving";
    this.writeWaiting();
    this.emit();
    void this.flush();
    return op.id;
  }

  private flush(): Promise<void> {
    this.sending ??= this.sendAll().finally(() => {
      this.sending = null;
    });
    return this.sending;
  }

  private async sendAll(): Promise<void> {
    clearTimeout(this.timer);
    while (this.waiting.length) {
      const op = this.waiting[0];
      const result = await this.deps.send(op);
      if (result.kind === "offline") {
        this.saveState = "offline";
        this.timer = setTimeout(() => void this.flush(), this.retryIn);
        this.retryIn = Math.min(this.retryIn * 2, LONGEST_RETRY);
        return this.emit();
      }
      if (result.kind === "login") {
        this.saveState = "login";
        return this.say(LOGIN_MESSAGE);
      }
      this.accept(op, result);
    }
    this.retryIn = FIRST_RETRY;
    this.saveState = "saved";
    if (this.message === LOGIN_MESSAGE) this.message = "";
    this.emit();
  }

  private accept(op: Op, result: Extract<SendResult, { version: number }>): void {
    this.waiting.shift();
    this.changes++;
    this.writeWaiting();
    const expected = this.confirmed.version + (result.kind === "saved" ? 1 : 0);
    if (result.version !== expected) this.forgetEdits();
    this.confirmed = { sheet: result.sheet, version: result.version };
    if (result.kind === "refused") {
      this.message = result.reason ?? "";
      this.undos = this.undos.filter((entry) => entry.opId !== op.id);
    }
    this.emit();
  }

  private async sendThenLoad(): Promise<void> {
    await this.flush();
    if (this.waiting.length) return;
    const before = this.changes;
    const loaded = await this.deps.load();
    if (!loaded || before !== this.changes) return;
    if (loaded.version !== this.confirmed.version) this.forgetEdits();
    this.confirmed = { sheet: loaded.sheet, version: loaded.version };
    this.emit();
  }

  /** The other device changed something. Putting an old sheet back would wipe that, so those undos go. */
  private forgetEdits(): void {
    const lastEdit = this.undos.map((entry) => entry.undo.type).lastIndexOf("restore");
    this.undos = this.undos.slice(lastEdit + 1);
  }

  private makeSnapshot(): Snapshot {
    const sheet = this.waiting.reduce((now, op) => {
      const result = applyOp(now, op);
      return result.ok ? result.sheet : now;
    }, this.confirmed.sheet);
    return { sheet, version: this.confirmed.version + this.waiting.length, saveState: this.saveState, message: this.message };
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
    try {
      if (this.waiting.length) this.deps.storage.setItem(this.key, JSON.stringify(this.waiting));
      else this.deps.storage.removeItem(this.key);
    } catch {}
  }
}
