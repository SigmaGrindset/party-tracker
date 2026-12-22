"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { logInWithGoogle } from "@/client/login";

export function Login() {
  const [failed, setFailed] = useState(useSearchParams().has("error"));
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    setFailed(false);
    if (await logInWithGoogle()) return;
    setBusy(false);
    setFailed(true);
  }

  return (
    <main className="front" data-at="front">
      <div>
        <h1>Party Tracker</h1>
        <p>Your spell slots, hit dice and abilities, right where you left them.</p>
        {failed && <p className="oops" role="alert">The login didn&apos;t go through. Try again.</p>}
        <button className="gold" onClick={start} disabled={busy}>
          Log in with Google
        </button>
      </div>
    </main>
  );
}
