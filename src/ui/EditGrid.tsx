import { useId, useState, type FormEvent, type RefObject } from "react";
import { add, remove, rename, setLeft, setLevel, setRefill, setTotal, type NewRow } from "@/client/draft";
import { leftOf, maxOf, MAX_NAME, MAX_TOTAL, type Refill, type Sheet, type Tracker } from "@/rules/sheet";

export const NO_NEW_ROW: NewRow = { name: "", uses: 1, refill: "long" };

type BadName = RefObject<{ error: string; box: HTMLInputElement } | null>;

interface Props {
  draft: Sheet;
  onChange: (draft: Sheet) => void;
  newRow: NewRow;
  onNewRow: (row: NewRow) => void;
  say: (message: string) => void;
  badNameRef: BadName;
}

interface StepperProps {
  value: number;
  /** What the two buttons are called for screen readers. */
  lower: string;
  raise: string;
  onStep: (value: number) => void;
}

function Stepper({ value, lower, raise, onStep }: StepperProps) {
  return (
    <span className="num">
      <button type="button" aria-label={lower} onClick={() => onStep(value - 1)}>
        −
      </button>
      <b aria-live="polite">{value}</b>
      <button type="button" aria-label={raise} onClick={() => onStep(value + 1)}>
        +
      </button>
    </span>
  );
}

function RefillSelect({ value, withHalf, onPick }: { value: Refill; withHalf?: boolean; onPick: (refill: Refill) => void }) {
  return (
    <label>
      Comes back on
      <select value={value} onChange={(event) => onPick(event.target.value as Refill)}>
        <option value="long">Long rest</option>
        <option value="short">Short rest</option>
        {withHalf && <option value="half">Half on long rest</option>}
      </select>
    </label>
  );
}

function EditRow({ row, draft, onChange, say, badNameRef }: { row: Tracker } & Pick<Props, "draft" | "onChange" | "say" | "badNameRef">) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(row.name);
  const details = useId();
  const max = maxOf(row, draft.level);
  const left = leftOf(row, draft.level);

  function finishName(box: HTMLInputElement) {
    const renamed = rename(draft, row.key, name);
    if ("error" in renamed) {
      badNameRef.current = { error: renamed.error, box };
      return say(renamed.error);
    }
    if (badNameRef.current?.box === box) badNameRef.current = null;
    setName(renamed.trackers.find((t) => t.key === row.key)!.name);
    onChange(renamed);
  }

  function toggle() {
    setName(row.name);
    setOpen(!open);
  }

  return (
    <>
      <div className="er">
        <div className="nm">
          {row.name}
          <span className="count">
            {left} of {max} left
          </span>
        </div>
        <Stepper
          value={left}
          lower={`Lower ${row.name} left`}
          raise={`Raise ${row.name} left`}
          onStep={(value) => onChange(setLeft(draft, row.key, value))}
        />
        <button
          className="quiet"
          aria-label={open ? `Close ${row.name}` : `More about ${row.name}`}
          aria-expanded={open}
          aria-controls={details}
          onClick={toggle}
        >
          {open ? "Close" : "More"}
        </button>
      </div>
      {open && (
        <div className="more" id={details}>
          <label>
            Name
            <input
              value={name}
              maxLength={MAX_NAME}
              onChange={(event) => setName(event.target.value)}
              onBlur={(event) => finishName(event.target)}
              onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            />
          </label>
          <div>
            Total
            <Stepper
              value={max}
              lower={`Lower ${row.name} total`}
              raise={`Raise ${row.name} total`}
              onStep={(value) => onChange(setTotal(draft, row.key, value))}
            />
          </div>
          <RefillSelect value={row.refill} withHalf onPick={(refill) => onChange(setRefill(draft, row.key, refill))} />
          <button
            className="danger"
            aria-label={`Remove ${row.name}`}
            onClick={() => {
              onChange(remove(draft, row.key));
              say(`Removed ${row.name}`);
            }}
          >
            Remove
          </button>
        </div>
      )}
    </>
  );
}

function AddCard({ draft, onChange, newRow, onNewRow, say }: Omit<Props, "badNameRef">) {
  function submit(event: FormEvent) {
    event.preventDefault();
    const added = add(draft, newRow);
    if ("error" in added) return say(added.error);
    onChange(added);
    say(`Added ${added.trackers.at(-1)!.name}`);
    onNewRow(NO_NEW_ROW);
  }

  return (
    <div className="panel">
      <h2>Add something</h2>
      <form className="more add" onSubmit={submit}>
        <label>
          Name
          <input
            value={newRow.name}
            maxLength={MAX_NAME}
            placeholder="Staff charges"
            onChange={(event) => onNewRow({ ...newRow, name: event.target.value })}
          />
        </label>
        <div>
          Uses
          <Stepper
            value={newRow.uses}
            lower="Fewer uses"
            raise="More uses"
            onStep={(uses) => onNewRow({ ...newRow, uses: Math.min(MAX_TOTAL, Math.max(1, uses)) })}
          />
        </div>
        <RefillSelect value={newRow.refill} onPick={(refill) => onNewRow({ ...newRow, refill })} />
        <button className="quiet">Add</button>
      </form>
    </div>
  );
}

/** Every number and row, with buttons to fix them. */
export function EditGrid(props: Props) {
  const { draft, onChange } = props;
  const list = (title: string, group: Tracker["group"]) => {
    const rows = draft.trackers.filter((t) => t.group === group && maxOf(t, draft.level) > 0);
    if (!rows.length) return null;
    return (
      <div className="panel">
        <h2>{title}</h2>
        {rows.map((row) => (
          <EditRow key={row.key} row={row} draft={draft} onChange={onChange} say={props.say} badNameRef={props.badNameRef} />
        ))}
      </div>
    );
  };

  return (
    <main className="in grid">
      <div className="col">
        <div className="panel lvl">
          <h2>Character level</h2>
          <Stepper
            value={draft.level}
            lower="Lower level"
            raise="Raise level"
            onStep={(level) => onChange(setLevel(draft, level))}
          />
        </div>
        {list("Spell slots", "slot")}
      </div>
      <div className="col">
        {list("Used often", "main")}
        {list("Other abilities", "other")}
        <AddCard {...props} />
      </div>
    </main>
  );
}
