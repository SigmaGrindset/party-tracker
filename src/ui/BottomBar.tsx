import type { ReactNode } from "react";
import { restHints } from "@/rules/apply";
import type { Sheet } from "@/rules/sheet";
import { Icon } from "./Icon";

interface Props {
  message: string;
  /** Buttons that belong to the message, like the slots Harness can give back. */
  choices?: ReactNode;
  /** Leave out to hide Undo and the rests. */
  play?: { sheet: Sheet; onUndo: () => void; onRest: (rest: "short" | "long") => void };
}

/** The bar that stays at the bottom: what just happened, Undo and the rests. */
export function BottomBar({ message, choices, play }: Props) {
  const hints = play && restHints(play.sheet);
  return (
    <footer className="foot">
      <div className="in">
        <div id="msg">
          <span role="status">{message}</span>
          {choices}
        </div>
        {play && hints && (
          <>
            <button className="act small" onClick={play.onUndo}>
              <Icon name="i-undo" />
              <b>Undo</b>
            </button>
            <button className="act" onClick={() => play.onRest("short")}>
              <Icon name="i-fire" />
              <div>
                <b>Short rest</b>
                <span>{hints.short}</span>
              </div>
            </button>
            <button className="act" onClick={() => play.onRest("long")}>
              <Icon name="i-moon" />
              <div>
                <b>Long rest</b>
                <span>{hints.long}</span>
              </div>
            </button>
          </>
        )}
      </div>
    </footer>
  );
}
