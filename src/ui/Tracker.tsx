"use client";

import { useState } from "react";
import { logInWithGoogle } from "@/client/login";
import type { SaveState } from "@/client/tracker-store";
import { useTracker } from "@/client/use-tracker";
import { harnessChoices, type Change } from "@/rules/apply";
import type { Loaded, Tracker as Row } from "@/rules/sheet";
import { AccountMenu } from "./AccountMenu";
import { BottomBar } from "./BottomBar";
import { PlayGrid, buttonId } from "./PlayGrid";

const SAVE_LABELS: Record<SaveState, string> = {
  saved: "Saved",
  saving: "Saving",
  offline: "Not saved yet",
  login: "Log in again to save",
};

export function Tracker({ start, email }: { start: Loaded; email: string }) {
  const { store, sheet, saveState, message } = useTracker(start);
  const [asking, setAsking] = useState(false);
  const choices = asking ? harnessChoices(sheet) : null;
  const slots = choices?.ok ? choices.slots : [];

  function run(change: Change) {
    setAsking(false);
    store.run(change);
  }

  function use(row: Row) {
    if (row.effect !== "harness") return run({ type: "use", key: row.key });
    const possible = harnessChoices(sheet);
    if (!possible.ok) {
      setAsking(false);
      store.say(possible.reason);
    } else if (possible.slots.length === 1) {
      run({ type: "harness", slotKey: possible.slots[0].key });
    } else {
      setAsking(true);
    }
  }

  function giveBack(slot: Row) {
    run({ type: "harness", slotKey: slot.key });
    // The button that was just pressed is gone, so keyboard users go back to where they came from.
    const harness = sheet.trackers.find((t) => t.effect === "harness");
    if (harness) document.getElementById(buttonId(harness))?.focus();
  }

  async function logIn() {
    if (!(await logInWithGoogle())) store.say("The login didn't go through. Try again.");
  }

  return (
    <div id="app" data-at="app">
      <header className="in top">
        <div className="who">
          <h1>{sheet.name}</h1>
          <p>
            Level {sheet.level} {sheet.classLabel}
          </p>
        </div>
        <span className={saveState === "saved" ? "saved" : `saved busy ${saveState}`}>{SAVE_LABELS[saveState]}</span>
        <AccountMenu email={email} onFail={() => store.say("Couldn't log out. Try again.")} />
      </header>
      <PlayGrid sheet={sheet} onUse={use} />
      <BottomBar
        message={slots.length ? "Which slot do you want back?" : message}
        choices={
          <>
            {slots.map((slot) => (
              <button key={slot.key} className="quiet" onClick={() => giveBack(slot)}>
                {slot.name}
              </button>
            ))}
            {saveState === "login" && (
              <button className="quiet" onClick={logIn}>
                Log in
              </button>
            )}
          </>
        }
        play={{
          sheet,
          onRest: (rest) => run({ type: "rest", rest }),
          onUndo: () => {
            setAsking(false);
            store.undo();
          },
        }}
      />
    </div>
  );
}
