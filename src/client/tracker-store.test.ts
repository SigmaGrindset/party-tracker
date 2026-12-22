import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { applyOp, type Op } from "@/rules/apply";
import { zoro } from "@/rules/cleric";
import { leftOf, type Loaded, type Sheet } from "@/rules/sheet";
import { TrackerStore, type SendResult } from "./tracker-store";

const left = (sheet: Sheet, key: string) => leftOf(sheet.trackers.find((t) => t.key === key)!, sheet.level);

/** Behaves like the real server: applies each id once and counts versions. */
class FakeServer {
  sheet = zoro();
  version = 1;
  mode: "up" | "offline" | "login" | "loses replies" = "up";
  sent: Op[] = [];
  loads = 0;
  private seen = new Set<string>();

  loaded = (): Loaded => ({ id: "c1", version: this.version, sheet: this.sheet, notes: "", notesVersion: 1, recentOps: [...this.seen] });

  apply(op: Op): SendResult {
    if (this.seen.has(op.id)) return { kind: "saved", version: this.version, sheet: this.sheet };
    const old = op.type === "edit" && op.base !== this.version;
    const result = old ? ({ ok: false, reason: "changed elsewhere" } as const) : applyOp(this.sheet, op);
    if (!result.ok) return { kind: "refused", reason: result.reason, version: this.version, sheet: this.sheet };
    this.seen.add(op.id);
    this.sheet = result.sheet;
    this.version++;
    return { kind: "saved", version: this.version, sheet: this.sheet };
  }

  send = async (op: Op): Promise<SendResult> => {
    this.sent.push(op);
    await new Promise((resolve) => setTimeout(resolve, 50));
    if (this.mode === "offline") return { kind: "offline" };
    if (this.mode === "login") return { kind: "login" };
    const result = this.apply(op);
    return this.mode === "loses replies" ? { kind: "offline" } : result;
  };

  load = async (): Promise<Loaded | null> => {
    this.loads++;
    return this.mode === "up" ? this.loaded() : null;
  };

  otherDevice(key: string) {
    this.apply({ type: "use", key, id: crypto.randomUUID() });
  }
}

class FakeStorage {
  items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => void this.items.set(key, value);
  removeItem = (key: string) => void this.items.delete(key);
}

let server: FakeServer;
let storage: FakeStorage;
const open = () => new TrackerStore(server.loaded(), { send: server.send, load: server.load, storage });
const settle = () => vi.advanceTimersByTimeAsync(1000);

beforeEach(() => {
  vi.useFakeTimers();
  server = new FakeServer();
  storage = new FakeStorage();
});
afterEach(() => vi.useRealTimers());

describe("a tap", () => {
  test("shows at once, then saves", async () => {
    const store = open();
    const seen: string[] = [];
    store.subscribe(() => seen.push(store.getSnapshot().saveState));
    store.run({ type: "use", key: "s2" });
    expect(left(store.getSnapshot().sheet, "s2")).toBe(1);
    expect(store.getSnapshot()).toMatchObject({ saveState: "saving", message: "Used a level 2 slot, 1 left" });
    await settle();
    expect(store.getSnapshot()).toMatchObject({ saveState: "saved", version: 2 });
    expect(seen).toContain("saving");
    expect(left(server.sheet, "s2")).toBe(1);
  });

  test("that isn't allowed says why and sends nothing", async () => {
    const store = open();
    store.run({ type: "use", key: "s5" });
    await settle();
    expect(store.getSnapshot().message).toBe("Level 5: none left");
    expect(server.sent).toEqual([]);
  });

  test("three quick ones are sent one at a time, in order", async () => {
    const store = open();
    for (const key of ["s2", "cd", "st"]) store.run({ type: "use", key });
    await vi.advanceTimersByTimeAsync(10);
    expect(server.sent).toHaveLength(1);
    await settle();
    expect(server.sent.map((op) => op.type === "use" && op.key)).toEqual(["s2", "cd", "st"]);
    expect(store.getSnapshot()).toMatchObject({ version: 4, saveState: "saved" });
  });

  test("the snapshot is the same object until something changes", () => {
    const store = open();
    expect(store.getSnapshot()).toBe(store.getSnapshot());
  });
});

describe("no connection", () => {
  test("keeps the tap and retries after 3, 6, 12, 24, then every 30 seconds", async () => {
    server.mode = "offline";
    const store = open();
    store.run({ type: "use", key: "s2" });
    const times: number[] = [];
    let count = 0;
    for (let second = 0; second <= 110; second++) {
      await vi.advanceTimersByTimeAsync(second === 0 ? 0 : 1000);
      if (server.sent.length > count) times.push(second);
      count = server.sent.length;
    }
    expect(times).toEqual([0, 4, 10, 22, 46, 76, 106]);
    expect(store.getSnapshot().saveState).toBe("offline");
    expect(left(store.getSnapshot().sheet, "s2")).toBe(1);
  });

  test("sends at once when the app is opened again", async () => {
    server.mode = "offline";
    const store = open();
    store.run({ type: "use", key: "s2" });
    await settle();
    server.mode = "up";
    void store.refresh();
    await settle();
    expect(store.getSnapshot()).toMatchObject({ saveState: "saved", version: 2 });
  });

  test("a save whose reply got lost counts once", async () => {
    server.mode = "loses replies";
    const store = open();
    store.run({ type: "use", key: "s2" });
    await settle();
    server.mode = "up";
    await vi.advanceTimersByTimeAsync(5000);
    expect(store.getSnapshot()).toMatchObject({ saveState: "saved", version: 2 });
    expect(left(store.getSnapshot().sheet, "s2")).toBe(1);
    expect(left(server.sheet, "s2")).toBe(1);
  });
});

describe("closing the app before a tap is saved", () => {
  test("shows it and sends it with the same id next time", async () => {
    server.mode = "offline";
    open().run({ type: "use", key: "s2" });
    await settle();
    const firstId = server.sent[0].id;
    server.mode = "up";
    server.sent = [];

    const again = open();
    expect(left(again.getSnapshot().sheet, "s2")).toBe(1);
    void again.refresh();
    await settle();
    expect(server.sent.map((op) => op.id)).toEqual([firstId]);
    expect(storage.items.size).toBe(0);
  });

  test("doesn't count it twice when it was saved and only the reply got lost", async () => {
    server.mode = "loses replies";
    open().run({ type: "use", key: "s2" });
    await settle();
    expect(left(open().getSnapshot().sheet, "s2")).toBe(1);
  });

  test.each(["not json", '{"a":1}', '[{"id":"x"}]', "null"])("ignores broken storage: %s", (text) => {
    storage.items.set("tracker-outbox:c1", text);
    expect(open().getSnapshot().sheet).toEqual(zoro());
  });

  test("works when storage is blocked", async () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    const store = new TrackerStore(server.loaded(), {
      send: server.send, load: server.load, storage: { getItem: blocked, setItem: blocked, removeItem: blocked },
    });
    store.run({ type: "use", key: "s2" });
    await settle();
    expect(store.getSnapshot().saveState).toBe("saved");
  });
});

describe("the login ran out", () => {
  test("keeps the tap, stops trying and says so", async () => {
    server.mode = "login";
    const store = open();
    store.run({ type: "use", key: "s2" });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(server.sent).toHaveLength(1);
    expect(store.getSnapshot()).toMatchObject({ saveState: "login", message: "Log in again to save" });
    expect(left(store.getSnapshot().sheet, "s2")).toBe(1);
    expect(storage.items.has("tracker-outbox:c1")).toBe(true);
  });
});

describe("Undo", () => {
  test("goes newest first, then says there's nothing left", async () => {
    const store = open();
    store.run({ type: "use", key: "s2" });
    store.run({ type: "use", key: "cd" });
    store.undo();
    expect([left(store.getSnapshot().sheet, "s2"), left(store.getSnapshot().sheet, "cd")]).toEqual([1, 2]);
    expect(store.getSnapshot().message).toBe("Undone");
    store.undo();
    expect(left(store.getSnapshot().sheet, "s2")).toBe(2);
    store.undo();
    expect(store.getSnapshot().message).toBe("Nothing to undo");
    await settle();
    expect(server.sheet).toEqual(zoro());
  });

  test("puts a saved edit back", async () => {
    const store = open();
    store.run({ type: "edit", base: 1, sheet: { ...zoro(), level: 9 } });
    await settle();
    store.undo();
    await settle();
    expect(server.sheet).toEqual(zoro());
    expect(server.version).toBe(3);
  });

  test("puts an edit back even while taps are still being sent", async () => {
    const store = open();
    store.run({ type: "use", key: "s2" });
    store.run({ type: "edit", base: store.getSnapshot().version, sheet: { ...store.getSnapshot().sheet, level: 9 } });
    store.undo();
    await settle();
    expect(server.sheet.level).toBe(8);
    expect(left(server.sheet, "s2")).toBe(1);
    expect(store.getSnapshot().saveState).toBe("saved");
  });

  test("takes back only this device's tap when both used something", async () => {
    const store = open();
    store.run({ type: "use", key: "s2" });
    await settle();
    server.otherDevice("s2");
    await store.refresh();
    expect(left(store.getSnapshot().sheet, "s2")).toBe(0);
    store.undo();
    await settle();
    expect(left(server.sheet, "s2")).toBe(1);
  });

  test("can't put back an edit, or anything before it, once the other device changed something", async () => {
    const store = open();
    store.run({ type: "use", key: "st" });
    store.run({ type: "edit", base: store.getSnapshot().version, sheet: { ...store.getSnapshot().sheet, level: 9 } });
    await settle();
    server.otherDevice("s2");
    await store.refresh();
    store.run({ type: "use", key: "cd" });
    await settle();
    store.undo();
    expect(left(store.getSnapshot().sheet, "cd")).toBe(2);
    store.undo();
    expect(store.getSnapshot().message).toBe("Nothing to undo");
    expect(store.getSnapshot().sheet.level).toBe(9);
  });

  test("notices the other device from a save's reply too", async () => {
    const store = open();
    store.run({ type: "edit", base: 1, sheet: { ...zoro(), level: 9 } });
    await settle();
    server.otherDevice("s2");
    store.run({ type: "use", key: "cd" });
    await settle();
    store.undo();
    store.undo();
    expect(store.getSnapshot().message).toBe("Nothing to undo");
    expect(store.getSnapshot().sheet.level).toBe(9);
  });
});

describe("the other device", () => {
  test("its changes show after coming back to the app", async () => {
    const store = open();
    server.otherDevice("s2");
    await store.refresh();
    expect(left(store.getSnapshot().sheet, "s2")).toBe(1);
  });

  test("when it used the last one, this tap is taken back and can't be undone", async () => {
    const store = open();
    server.otherDevice("s1");
    store.run({ type: "use", key: "s1" });
    expect(left(store.getSnapshot().sheet, "s1")).toBe(0);
    await settle();
    expect(store.getSnapshot()).toMatchObject({ message: "Level 1: none left", saveState: "saved" });
    store.undo();
    await settle();
    expect(store.getSnapshot().message).toBe("Nothing to undo");
    expect(left(server.sheet, "s1")).toBe(0);
  });

  test("a load that started before a tap doesn't hide the tap", async () => {
    const store = open();
    const refreshing = store.refresh();
    store.run({ type: "use", key: "s2" });
    await refreshing;
    expect(left(store.getSnapshot().sheet, "s2")).toBe(1);
    await settle();
    expect(left(store.getSnapshot().sheet, "s2")).toBe(1);
  });
});

test("nothing is sent or loaded while nothing happens", async () => {
  open();
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect([server.sent.length, server.loads]).toEqual([0, 0]);
});
