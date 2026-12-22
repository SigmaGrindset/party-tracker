"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { Loaded } from "@/rules/sheet";
import { loadCharacter, sendNotes, sendOp } from "./api";
import { NotesStore } from "./notes-store";
import { deviceStorage } from "./storage";
import { TrackerStore, type SaveState } from "./tracker-store";

function createStores(start: Loaded) {
  const storage = deviceStorage();
  const notes = new NotesStore(start, { send: sendNotes, storage });
  const load = async () => {
    const result = await loadCharacter();
    if (result.kind === "loaded") notes.adopt(result.loaded.notes, result.loaded.notesVersion);
    return result;
  };
  const isVisible = () => document.visibilityState === "visible";
  return { store: new TrackerStore(start, { send: sendOp, load, storage, isVisible }), notes };
}

const WORST_FIRST: SaveState[] = ["login", "offline", "saving", "old", "saved"];

/** The numbers and the notes. They get the newest ones when you come back to the page, never on a timer. */
export function useTracker(start: Loaded) {
  const [{ store, notes }] = useState(() => createStores(start));
  const tracker = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const written = useSyncExternalStore(notes.subscribe, notes.getSnapshot, notes.getServerSnapshot);

  useEffect(() => {
    const saveNotes = () => void notes.flush();
    const refresh = () => {
      saveNotes();
      void store.refresh();
    };
    const whenVisibleOrHidden = () => (document.visibilityState === "visible" ? refresh() : saveNotes());
    const whenRestored = (event: PageTransitionEvent) => event.persisted && refresh();
    if (store.getSnapshot().saveState !== "saved") void store.refresh();
    saveNotes();
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("pageshow", whenRestored);
    window.addEventListener("pagehide", saveNotes);
    document.addEventListener("visibilitychange", whenVisibleOrHidden);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("pageshow", whenRestored);
      window.removeEventListener("pagehide", saveNotes);
      document.removeEventListener("visibilitychange", whenVisibleOrHidden);
    };
  }, [store, notes]);

  const saveState = WORST_FIRST.find((state) => state === tracker.saveState || state === written.saveState)!;
  return { store, notes, ...tracker, text: written.text, saveState };
}
