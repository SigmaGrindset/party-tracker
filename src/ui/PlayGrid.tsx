import type { CSSProperties, ReactNode } from "react";
import { leftOf, maxOf, type Sheet, type Tracker } from "@/rules/sheet";
import { Icon } from "./Icon";
import { Pips } from "./Pips";

interface RowProps {
  row: Tracker;
  level: number;
  onUse: (row: Tracker) => void;
}

/** More pictures than this don't fit next to an ability's name, so only the number shows. */
const MOST_STARS = 6;

export const buttonId = (row: Tracker) => `use-${row.key}`;

function UseButton({ row, level, onUse }: RowProps) {
  const left = leftOf(row, level);
  return (
    <button
      id={buttonId(row)}
      className={left ? "use" : "use none"}
      aria-label={left ? `Use ${row.name}, ${left} left` : `${row.name}: None left`}
      onClick={() => onUse(row)}
    >
      {left ? "Use" : "None left"}
    </button>
  );
}

function Left({ row, level }: Omit<RowProps, "onUse">) {
  const left = leftOf(row, level);
  return <div className={left ? "big" : "big zero"}>{left}</div>;
}

function Slot({ row, level, onUse }: RowProps) {
  return (
    <div className="slot">
      <h3>{row.name}</h3>
      <Left row={row} level={level} />
      <span className="count">of {maxOf(row, level)} left</span>
      <Pips row={row} level={level} />
      <UseButton row={row} level={level} onUse={onUse} />
    </div>
  );
}

function Pool({ row, level, onUse }: RowProps) {
  return (
    <div className="panel pool">
      <Left row={row} level={level} />
      <h2>{row.name}</h2>
      <span className="count">of {maxOf(row, level)} left</span>
      <UseButton row={row} level={level} onUse={onUse} />
      <Pips row={row} level={level} />
    </div>
  );
}

function Ability({ row, level, onUse }: RowProps) {
  const max = maxOf(row, level);
  const count = (
    <span className="count">
      {leftOf(row, level)} of {max} left
    </span>
  );
  return (
    <div className="ab">
      <Icon name={`i-${row.icon}`} />
      <div>
        <h3>{row.name}</h3>
        {max > MOST_STARS ? <span className="pips">{count}</span> : <Pips row={row} level={level}>{count}</Pips>}
      </div>
      <UseButton row={row} level={level} onUse={onUse} />
    </div>
  );
}

/** What you need while playing: how much is left, and a Use button for each. */
export function PlayGrid({ sheet, onUse, children }: { sheet: Sheet; onUse: (row: Tracker) => void; children: ReactNode }) {
  const { level } = sheet;
  const of = (group: Tracker["group"]) => sheet.trackers.filter((t) => t.group === group && maxOf(t, level) > 0);
  const slots = of("slot");
  const main = of("main");
  const other = of("other");

  return (
    <main className="in grid">
      <div className="col">
        {slots.length > 0 && (
          <div className="panel">
            <h2>Spell slots</h2>
            <div className={slots.length > 4 ? "slots tight" : "slots"} style={{ "--n": Math.min(5, slots.length) } as CSSProperties}>
              {slots.map((row) => <Slot key={row.key} row={row} level={level} onUse={onUse} />)}
            </div>
          </div>
        )}
        {main.length > 0 && (
          <div className="pair">
            {main.map((row) => <Pool key={row.key} row={row} level={level} onUse={onUse} />)}
          </div>
        )}
      </div>
      <div className="col">
        {other.length > 0 && (
          <div className="panel">
            <h2>Other abilities</h2>
            {other.map((row) => <Ability key={row.key} row={row} level={level} onUse={onUse} />)}
          </div>
        )}
        {children}
      </div>
    </main>
  );
}
