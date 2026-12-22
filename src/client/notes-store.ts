import { z } from "zod";
import { MAX_TRIED, type NotesSave } from "@/rules/saving";
import type { Loaded } from "@/rules/sheet";
import type { NotesResult } from "./api";
import { FIRST_RETRY, LONGEST_RETRY, type SafeStorage, type SaveState } from "./tracker-store";

const PAUSE = 1_000;
const DIVIDER = "\n\n--- From your other device ---\n";
const unsavedSchema = z.object({
  text: z.string(),
  base: z.number(),
  tried: z.array(z.string()),
  /** The save that already carried exactly this text, if there was one. */
  sent: z.string().nullable(),
});

interface Deps {
  send(save: NotesSave): Promise<NotesResult>;
  storage: SafeStorage;
}

export interface NotesSnapshot {
  text: string;
  saveState: SaveState;
}

/** The notes on this device. They save a second after the last key, and unsaved text survives closing the app. */
export class NotesStore {
  private text: string;
  private saved: string;
  /** The version the text here was written on top of. */
  private base: number;
  /** Saves since then without an answer. Any of them may have arrived, and the text here includes them all. */
  private tried: string[] = [];
  private last: { id: string; text: string } | null = null;
  private snapshot: NotesSnapshot;
  private readonly first: NotesSnapshot;
  private readonly key: string;
  private readonly listeners = new Set<() => void>();
  private pause: ReturnType<typeof setTimeout> | undefined;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private retryIn = FIRST_RETRY;
  private sending: Promise<void> | null = null;

  constructor(start: Pick<Loaded, "id" | "notes" | "notesVersion" | "noteSaves">, private readonly deps: Deps) {
    this.key = `tracker-notes:${start.id}`;
    this.text = this.saved = start.notes;
    this.base = start.notesVersion;
    const unsaved = this.readUnsaved();
    if (unsaved) {
      const { text, base, tried, sent } = unsaved;
      if (text === start.notes || (sent && start.noteSaves.includes(sent))) {
        // It did arrive, just before the app was closed.
        this.keepUnsaved();
      } else {
        this.text = text;
        this.base = base;
        this.tried = tried;
        this.last = sent ? { id: sent, text } : null;
      }
    }
    this.first = { text: start.notes, saveState: "saved" };
    this.snapshot = { text: this.text, saveState: this.isSaved() ? "saved" : "saving" };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): NotesSnapshot => this.snapshot;

  /** What the server drew, before this device's unsaved text is known. */
  getServerSnapshot = (): NotesSnapshot => this.first;

  type(text: string): void {
    this.text = text;
    this.keepUnsaved();
    clearTimeout(this.pause);
    this.pause = undefined;
    if (this.isSaved() && !this.sending) return this.show("saved");
    this.pause = setTimeout(() => void this.flush(), PAUSE);
    this.show(this.snapshot.saveState === "saved" ? "saving" : this.snapshot.saveState);
  }

  /** Saves now what isn't saved yet. */
  flush(): Promise<void> {
    clearTimeout(this.pause);
    this.pause = undefined;
    this.sending ??= this.sendAll().finally(() => {
      this.sending = null;
    });
    return this.sending;
  }

  /** Takes over notes that were loaded from the server, unless there's something newer here. */
  adopt(notes: string, version: number): void {
    if (this.sending || !this.isSaved() || version <= this.base) return;
    this.text = this.saved = notes;
    this.base = version;
    this.show("saved");
  }

  private isSaved(): boolean {
    return this.text === this.saved && this.tried.length === 0;
  }

  private async sendAll(): Promise<void> {
    clearTimeout(this.retry);
    while (!this.isSaved()) {
      const sent = this.nextSave();
      const result = await this.deps.send(sent);
      if (result.kind === "offline") {
        this.retry = setTimeout(() => void this.flush(), this.retryIn);
        this.retryIn = Math.min(this.retryIn * 2, LONGEST_RETRY);
        return this.show("offline");
      }
      if (result.kind === "login") return this.show("login");

      this.base = result.version;
      this.saved = result.notes;
      this.tried = [];
      this.last = null;
      if (result.notes !== sent.notes) {
        // The other device wrote something. If this text is in there already, that's the whole story.
        const included = result.kind === "saved" && this.text === sent.notes;
        this.text = included ? result.notes : keepBoth(this.text, result.notes);
      }
      this.keepUnsaved();
      this.retryIn = FIRST_RETRY;
      this.show(this.isSaved() ? "saved" : "saving");
      // Still typing: the next save comes after the pause.
      if (this.pause) return;
    }
    this.show("saved");
  }

  /** The same text keeps its id, so sending it again counts once. */
  private nextSave(): NotesSave {
    if (this.last?.text !== this.text) {
      this.last = { id: crypto.randomUUID(), text: this.text };
      this.tried = [...this.tried, this.last.id].slice(-MAX_TRIED);
    }
    this.keepUnsaved();
    return { id: this.last.id, notes: this.text, base: this.base, tried: this.tried };
  }

  private show(saveState: SaveState): void {
    this.snapshot = { text: this.text, saveState };
    this.listeners.forEach((listener) => listener());
  }

  private readUnsaved(): z.infer<typeof unsavedSchema> | null {
    try {
      return unsavedSchema.parse(JSON.parse(this.deps.storage.getItem(this.key) ?? "null"));
    } catch {
      return null;
    }
  }

  private keepUnsaved(): void {
    try {
      if (this.isSaved()) return this.deps.storage.removeItem(this.key);
      const { text, base, tried, last } = this;
      const sent = last?.text === text ? last.id : null;
      this.deps.storage.setItem(this.key, JSON.stringify({ text, base, tried, sent }));
    } catch {}
  }
}

/** Both devices wrote something, so neither may disappear. */
function keepBoth(mine: string, theirs: string): string {
  if (!theirs.trim()) return mine;
  if (!mine.trim()) return theirs;
  return mine + DIVIDER + theirs;
}
