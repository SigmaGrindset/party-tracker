"use client";

import { useState } from "react";
import { logInWithGoogle, logOut } from "@/client/login";

export function NotInvited({ email }: { email: string }) {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function switchAccount() {
    setBusy(true);
    setFailed(false);
    if ((await logOut()) && (await logInWithGoogle())) return;
    setBusy(false);
    setFailed(true);
  }

  return (
    <main className="front" data-at="front">
      <div>
        <h1>Not invited yet</h1>
        <p>
          You&apos;re logged in as {email}, but this account doesn&apos;t have a character here.
        </p>
        {failed && <p className="oops" role="alert">That didn&apos;t go through. Try again.</p>}
        <button className="gold" onClick={switchAccount} disabled={busy}>
          Use another account
        </button>
      </div>
    </main>
  );
}
