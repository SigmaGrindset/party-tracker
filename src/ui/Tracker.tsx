import type { Loaded } from "@/rules/sheet";

export function Tracker({ start }: { start: Loaded; email: string }) {
  return (
    <section id="app" data-at="app">
      <h1>{start.sheet.name}</h1>
    </section>
  );
}
