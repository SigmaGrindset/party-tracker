"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { logInWithGoogle } from "@/client/login";
import { useLeaving } from "./use-leaving";

export function Login() {
  const { start, busy, failed } = useLeaving(logInWithGoogle, useSearchParams().has("error"));

  return (
    <main className="front" data-at="front">
      <div>
        <h1>Tiny Hut</h1>
        <p>Your spell slots, hit dice and abilities, right where you left them.</p>
        {failed && <p className="oops" role="alert">The login didn&apos;t go through. Try again.</p>}
        <button className="gold" onClick={start} disabled={busy}>
          Log in with Google
        </button>
        <Link className="fine" href="/privacy">
          Privacy
        </Link>
      </div>
    </main>
  );
}
