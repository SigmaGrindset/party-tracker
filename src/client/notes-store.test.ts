import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { saveNotesOn, type NotesSave, type StoredNotes } from "@/rules/saving";
import type { NotesResult } from "./api";
import { NotesStore } from "./notes-store";

/** Keeps the notes in memory instead of a database. The rules are the real server's. */
class Server {
  stored: StoredNotes = { notes: "Aid until 9", notesVersion: 5, noteSaves: [] };
  mode: "up" | "offline" | "login" | "loses replies" = "up";
  sent: string[] = [];
  gate: Promise<void> | null = null;

  get notes() {
    return this.stored.notes;
  }
  get version() {
    return this.stored.notesVersion;
  }

  otherDevice(notes: string) {
    this.save({ id: crypto.randomUUID(), notes, base: this.version, tried: [] });
  }

  send = async (save: NotesSave): Promise<NotesResult> => {
    this.sent.push(save.notes);
    await this.gate;
    if (this.mode === "loses replies") {
      this.save(save);
      return { kind: "offline" };
    }
    if (this.mode !== "up") return { kind: this.mode };
    return this.save(save);
  };

  private save(save: NotesSave): NotesResult {
    const { saved, stored } = saveNotesOn(this.stored, save);
    this.stored = stored;
    return { kind: saved ? "saved" : "conflict", notes: this.notes, version: this.version };
  }
}

let server: Server;
let saved: Map<string, string>;
const storage = {
  getItem: (key: string) => saved.get(key) ?? null,
  setItem: (key: string, value: string) => void saved.set(key, value),
  removeItem: (key: string) => void saved.delete(key),
};
const KEY = "tracker-notes:c1";
const open = (deps = {}) =>
  new NotesStore({ id: "c1", ...server.stored }, { send: server.send, storage, ...deps });
const wait = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

beforeEach(() => {
  vi.useFakeTimers();
  server = new Server();
  saved = new Map();
});
afterEach(() => vi.useRealTimers());

test("starts with the saved notes and sends nothing", async () => {
  const notes = open();
  expect(notes.getSnapshot()).toEqual({ text: "Aid until 9", saveState: "saved" });
  await notes.flush();
  await wait(120);
  expect(server.sent).toEqual([]);
});

test("saves once, a second after the last key", async () => {
  const notes = open();
  const seen = vi.fn();
  notes.subscribe(seen);
  for (const text of ["B", "Bl", "Ble"]) {
    notes.type(text);
    await wait(0.9);
  }
  expect(server.sent).toEqual([]);
  expect(notes.getSnapshot()).toEqual({ text: "Ble", saveState: "saving" });
  await wait(0.1);
  expect(server.sent).toEqual(["Ble"]);
  expect(notes.getSnapshot()).toEqual({ text: "Ble", saveState: "saved" });
  expect(seen).toHaveBeenCalled();
  await wait(120);
  expect(server.sent).toEqual(["Ble"]);
});

test("the snapshot stays the same object until something changes", () => {
  const notes = open();
  expect(notes.getSnapshot()).toBe(notes.getSnapshot());
});

test("typing during a save triggers another save", async () => {
  const notes = open();
  let openGate = () => {};
  server.gate = new Promise((resolve) => (openGate = resolve));
  notes.type("one");
  await wait(1);
  notes.type("one two");
  await wait(5);
  expect(server.sent).toEqual(["one"]);
  expect(notes.getSnapshot().saveState).toBe("saving");
  openGate();
  await wait(1);
  expect(server.sent).toEqual(["one", "one two"]);
  expect(server.notes).toBe("one two");
  expect(notes.getSnapshot().saveState).toBe("saved");
});

test("while you keep typing, the next save waits for a pause", async () => {
  const notes = open();
  let openGate = () => {};
  server.gate = new Promise((resolve) => (openGate = resolve));
  notes.type("one");
  await wait(1);
  notes.type("one t");
  openGate();
  await wait(0.5);
  notes.type("one two");
  await wait(0.9);
  expect(server.sent).toEqual(["one"]);
  expect(notes.getSnapshot()).toEqual({ text: "one two", saveState: "saving" });
  await wait(0.1);
  expect(server.sent).toEqual(["one", "one two"]);
  expect(notes.getSnapshot().saveState).toBe("saved");
});

test("changing the text back before it's saved sends nothing", async () => {
  const notes = open();
  notes.type("oops");
  notes.type("Aid until 9");
  await wait(2);
  expect(server.sent).toEqual([]);
  expect(saved.has(KEY)).toBe(false);
  expect(notes.getSnapshot().saveState).toBe("saved");
});

describe("unsaved text survives", () => {
  test("closing the app", async () => {
    open().type("Bless on us");
    const again = open();
    expect(again.getSnapshot()).toEqual({ text: "Bless on us", saveState: "saving" });
    expect(again.getServerSnapshot()).toEqual({ text: "Aid until 9", saveState: "saved" });
    await again.flush();
    expect(server.notes).toBe("Bless on us");
    expect(saved.has(KEY)).toBe(false);
  });

  test("closing the app, while the other device changed the notes", async () => {
    open().type("mine");
    server.otherDevice("theirs");
    const again = open();
    await again.flush();
    expect(server.notes).toBe("mine\n\n--- From your other device ---\ntheirs");
  });

  test.each(["not json", "null", "{}", '{"text":5,"base":1}', '{"text":"x","base":1}'])("broken storage: %s", (value) => {
    saved.set(KEY, value);
    expect(open().getSnapshot()).toEqual({ text: "Aid until 9", saveState: "saved" });
  });

  test("blocked storage", async () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    const notes = open({ storage: { getItem: blocked, setItem: blocked, removeItem: blocked } });
    notes.type("still works");
    await wait(1);
    expect(server.notes).toBe("still works");
  });
});

describe("without a connection", () => {
  test("tries again after 3, 6, 12, 24 and then every 30 seconds", async () => {
    server.mode = "offline";
    const notes = open();
    notes.type("later");
    await wait(1);
    expect(notes.getSnapshot().saveState).toBe("offline");
    const tries = [];
    for (let second = 1; second <= 110; second++) {
      const before = server.sent.length;
      await wait(1);
      if (server.sent.length > before) tries.push(second);
    }
    expect(tries).toEqual([3, 9, 21, 45, 75, 105]);
    server.mode = "up";
    await notes.flush();
    expect(server.notes).toBe("later");
    expect(notes.getSnapshot().saveState).toBe("saved");
    const total = server.sent.length;
    await wait(120);
    expect(server.sent.length).toBe(total);
  });

  test("typing doesn't hide that it isn't saved", async () => {
    server.mode = "offline";
    const notes = open();
    notes.type("a");
    await wait(1);
    notes.type("ab");
    expect(notes.getSnapshot().saveState).toBe("offline");
  });

  test("logged out: keeps the text and stops trying", async () => {
    server.mode = "login";
    const notes = open();
    notes.type("keep me");
    await wait(1);
    expect(notes.getSnapshot()).toEqual({ text: "keep me", saveState: "login" });
    await wait(300);
    expect(server.sent.length).toBe(1);
    server.mode = "up";
    await open().flush();
    expect(server.notes).toBe("keep me");
  });
});

describe("when the other device changed the notes too", () => {
  const theyWrite = (text: string) => server.otherDevice(text);

  test("keeps both", async () => {
    const notes = open();
    theyWrite("Bless, 1 minute");
    notes.type("Aid until 9, web on the door");
    await wait(1);
    const both = "Aid until 9, web on the door\n\n--- From your other device ---\nBless, 1 minute";
    expect(notes.getSnapshot()).toEqual({ text: both, saveState: "saved" });
    expect(server.notes).toBe(both);
  });

  test("keeps what was typed while finding out", async () => {
    const notes = open();
    theyWrite("theirs");
    let openGate = () => {};
    server.gate = new Promise((resolve) => (openGate = resolve));
    notes.type("mine");
    await wait(1);
    notes.type("mine and more");
    openGate();
    await wait(1);
    expect(server.notes).toBe("mine and more\n\n--- From your other device ---\ntheirs");
  });

  test.each([["they emptied it", "mine", "", "mine"], ["I emptied it", "", "theirs", "theirs"]])(
    "no divider when %s",
    async (_, mine, theirs, result) => {
      const notes = open();
      theyWrite(theirs);
      notes.type(mine);
      await wait(1);
      expect(server.notes).toBe(result);
      expect(notes.getSnapshot()).toEqual({ text: result, saveState: "saved" });
    },
  );
});

describe("notes never clash with themselves", () => {
  /** The text arrives, but this device never hears back. */
  const loseReplies = () => (server.mode = "loses replies");
  const theyAdd = (text: string) => server.otherDevice(server.notes + text);

  test("when the app closed right after a save, and you type more next time", async () => {
    const notes = open();
    loseReplies();
    notes.type("Aid on the party");
    await notes.flush();
    server.mode = "up";
    const again = open();
    expect(again.getSnapshot()).toEqual({ text: "Aid on the party", saveState: "saved" });
    expect(saved.has(KEY)).toBe(false);
    again.type("Aid on the party, 5 hours");
    await wait(1);
    expect(server.notes).toBe("Aid on the party, 5 hours");
  });

  test("when a reply got lost and you kept typing", async () => {
    const notes = open();
    loseReplies();
    notes.type("Aid");
    await wait(1);
    notes.type("Aid, Bless");
    server.mode = "up";
    await wait(4);
    expect(server.notes).toBe("Aid, Bless");
    expect(notes.getSnapshot()).toEqual({ text: "Aid, Bless", saveState: "saved" });
  });

  test("when the app closed with newer text while a save was on its way", async () => {
    const notes = open();
    loseReplies();
    let openGate = () => {};
    server.gate = new Promise((resolve) => (openGate = resolve));
    notes.type("Aid");
    void notes.flush();
    notes.type("Aid, Bless");
    openGate();
    await wait(0);
    server.mode = "up";
    expect(server.notes).toBe("Aid");
    const again = open();
    await again.flush();
    expect(server.notes).toBe("Aid, Bless");
  });

  test("when the save arrived, the app closed, and the other device added to it", async () => {
    const notes = open();
    loseReplies();
    notes.type("Aid");
    await notes.flush();
    server.mode = "up";
    theyAdd(", Bless");
    const again = open();
    expect(again.getSnapshot()).toEqual({ text: "Aid, Bless", saveState: "saved" });
    await again.flush();
    expect(server.notes).toBe("Aid, Bless");
  });

  test("when the save arrived, the reply got lost, and the other device added to it", async () => {
    const notes = open();
    loseReplies();
    notes.type("Aid");
    await wait(1);
    server.mode = "up";
    theyAdd(", Bless");
    await wait(4);
    expect(server.notes).toBe("Aid, Bless");
    expect(notes.getSnapshot()).toEqual({ text: "Aid, Bless", saveState: "saved" });
  });
});

test("typing it back to how it was, after a save that arrived without an answer", async () => {
  const notes = open();
  server.mode = "loses replies";
  notes.type("oops");
  await wait(1);
  server.mode = "up";
  notes.type("Aid until 9");
  expect(notes.getSnapshot().saveState).not.toBe("saved");
  await wait(4);
  expect(server.notes).toBe("Aid until 9");
  expect(notes.getSnapshot()).toEqual({ text: "Aid until 9", saveState: "saved" });
});

describe("adopt", () => {
  test("shows newer notes and saves on top of them", async () => {
    const notes = open();
    server.otherDevice("from the phone");
    notes.adopt("from the phone", 6);
    expect(notes.getSnapshot().text).toBe("from the phone");
    notes.type("from the phone, and me");
    await wait(1);
    expect(server.notes).toBe("from the phone, and me");
  });
  test("changes nothing while there's unsaved text", () => {
    const notes = open();
    notes.type("mine");
    notes.adopt("theirs", 6);
    expect(notes.getSnapshot().text).toBe("mine");
  });
  test("ignores notes that were loaded before the last save", async () => {
    const notes = open();
    notes.type("new");
    await wait(1);
    notes.adopt("Aid until 9", 5);
    expect(notes.getSnapshot().text).toBe("new");
  });
});
