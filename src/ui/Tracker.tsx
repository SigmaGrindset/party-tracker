"use client";

import { useEffect, useRef, useState } from "react";
import { useTracker } from "@/client/use-tracker";
import type { Loaded, Sheet } from "@/rules/sheet";
import { EditScreen } from "./EditScreen";
import { Notes } from "./Notes";
import { PlayScreen } from "./PlayScreen";

export function Tracker({ start, email }: { start: Loaded; email: string }) {
  const { store, notes, sheet, version, saveState, message, text } = useTracker(start);
  // The numbers an edit starts from. New ones that arrive in the meantime don't touch it.
  const [edit, setEdit] = useState<{ sheet: Sheet; version: number } | null>(null);
  const [edited, setEdited] = useState(false);

  const editing = edit !== null;
  const wasEditing = useRef(editing);
  useEffect(() => {
    if (wasEditing.current !== editing) window.scrollTo(0, 0);
    wasEditing.current = editing;
  }, [editing]);

  function close(changed: Sheet | null) {
    if (edit && changed) store.run({ type: "edit", base: edit.version, sheet: changed });
    setEdit(null);
    setEdited(true);
  }

  return (
    <div id="app" data-at="app" className={editing ? "editing" : undefined}>
      {edit ? (
        <EditScreen start={edit.sheet} message={message} say={(text) => store.say(text)} onClose={close} />
      ) : (
        <PlayScreen
          store={store}
          sheet={sheet}
          saveState={saveState}
          message={message}
          email={email}
          notes={<Notes store={notes} text={text} />}
          focusEdit={edited}
          onEdit={() => {
            setEdit({ sheet, version });
            store.say("Nothing changes until you press Save");
          }}
        />
      )}
    </div>
  );
}
