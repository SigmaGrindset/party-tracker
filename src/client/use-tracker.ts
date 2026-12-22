"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { Loaded } from "@/rules/sheet";
import { loadCharacter, sendOp } from "./api";
import { deviceStorage } from "./storage";
import { TrackerStore } from "./tracker-store";

/** The tracker's store. It gets the newest numbers when you come back to the page, never on a timer. */
export function useTracker(start: Loaded) {
  const [store] = useState(() => new TrackerStore(start, { send: sendOp, load: loadCharacter, storage: deviceStorage() }));
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);

  useEffect(() => {
    const refresh = () => void store.refresh();
    const whenVisible = () => document.visibilityState === "visible" && refresh();
    const whenRestored = (event: PageTransitionEvent) => event.persisted && refresh();
    if (store.getSnapshot().saveState !== "saved") refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("pageshow", whenRestored);
    document.addEventListener("visibilitychange", whenVisible);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("pageshow", whenRestored);
      document.removeEventListener("visibilitychange", whenVisible);
    };
  }, [store]);

  return { store, ...snapshot };
}
