import { useEffect, useState } from "react";

/** For a button that leaves the page. leave resolves to false when that didn't work. */
export function useLeaving(leave: () => Promise<boolean>, failedBefore = false) {
  const [failed, setFailed] = useState(failedBefore);
  const [busy, setBusy] = useState(false);

  // Pressing Back can bring the page back exactly as it was left, with the button still off.
  useEffect(() => {
    const whenRestored = (event: PageTransitionEvent) => event.persisted && setBusy(false);
    window.addEventListener("pageshow", whenRestored);
    return () => window.removeEventListener("pageshow", whenRestored);
  }, []);

  async function start() {
    setBusy(true);
    setFailed(false);
    if (await leave()) return;
    setBusy(false);
    setFailed(true);
  }
  return { start, busy, failed };
}
