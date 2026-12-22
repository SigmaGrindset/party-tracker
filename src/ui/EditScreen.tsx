import { useRef, useState } from "react";
import { add, type NewRow } from "@/client/draft";
import type { Sheet } from "@/rules/sheet";
import { BottomBar } from "./BottomBar";
import { EditGrid, NO_NEW_ROW } from "./EditGrid";
import { Header } from "./Header";

interface Props {
  start: Sheet;
  message: string;
  say: (message: string) => void;
  /** Gets the edited sheet, or null when there's nothing to save. */
  onClose: (changed: Sheet | null) => void;
}

/** A working copy of the character. Nothing leaves this screen until Save. */
export function EditScreen({ start, message, say, onClose }: Props) {
  const [draft, setDraft] = useState(start);
  const [newRow, setNewRow] = useState<NewRow>(NO_NEW_ROW);
  /** A typed name that can't be used. It stays in its box until it's fixed. */
  const badNameRef = useRef<{ error: string; box: HTMLInputElement } | null>(null);

  function save() {
    if (badNameRef.current?.box.isConnected) {
      say(badNameRef.current.error);
      return badNameRef.current.box.focus();
    }
    // Someone who typed a new row and went straight to Save wants it added.
    const done = newRow.name.trim() ? add(draft, newRow) : draft;
    if ("error" in done) return say(done.error);
    if (JSON.stringify(done) === JSON.stringify(start)) {
      say("Nothing changed");
      return onClose(null);
    }
    onClose(done);
  }

  function cancel() {
    say("Changes thrown away");
    onClose(null);
  }

  return (
    <>
      <Header sheet={draft}>
        <button className="quiet" onClick={cancel}>
          Cancel
        </button>
        <button className="gold" onClick={save} autoFocus>
          Save
        </button>
      </Header>
      <EditGrid draft={draft} onChange={setDraft} newRow={newRow} onNewRow={setNewRow} say={say} badNameRef={badNameRef} />
      <BottomBar message={message} />
    </>
  );
}
