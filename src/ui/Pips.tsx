import { useState, type CSSProperties, type ReactNode } from "react";
import { leftOf, maxOf, type Tracker } from "@/rules/sheet";
import { Icon } from "./Icon";

const MOST_IN_A_ROW = 10;

/** The moons, suns, dice and stars. The ones that just changed flash. */
export function Pips({ row, level, children }: { row: Tracker; level: number; children?: ReactNode }) {
  const left = leftOf(row, level);
  const [change, setChange] = useState({ now: left, before: left });
  if (change.now !== left) setChange({ now: left, before: change.now });

  const max = maxOf(row, level);
  return (
    <span className="pips" style={{ "--row": Math.min(MOST_IN_A_ROW, max) } as CSSProperties}>
      {Array.from({ length: max }, (_, i) => {
        const on = i < left;
        const flash = on ? i >= change.before && "back" : i < change.before && "go";
        // A new key on each flip restarts the flash.
        return <Icon key={`${i}-${on}`} name={`${row.pip}-${on ? "on" : "off"}`} className={[row.pip, on && "on", flash].filter(Boolean).join(" ")} />;
      })}
      {children}
    </span>
  );
}
