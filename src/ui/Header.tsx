import type { ReactNode } from "react";
import type { Sheet } from "@/rules/sheet";

export function Header({ sheet, children }: { sheet: Sheet; children: ReactNode }) {
  return (
    <header className="in top">
      <div className="who">
        <h1>{sheet.name}</h1>
        <p>
          Level {sheet.level} {sheet.classLabel}
        </p>
      </div>
      {children}
    </header>
  );
}
