import type { NotesStore } from "@/client/notes-store";

const MAX_NOTES = 10_000;

export function Notes({ store, text }: { store: NotesStore; text: string }) {
  return (
    <div className="note">
      <label htmlFor="notes">Notes</label>
      <textarea
        id="notes"
        value={text}
        maxLength={MAX_NOTES}
        spellCheck={false}
        placeholder="Spells still running, things to remember"
        onChange={(event) => store.type(event.target.value)}
      />
    </div>
  );
}
