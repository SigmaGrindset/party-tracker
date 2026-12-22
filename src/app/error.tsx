"use client";

/** Shown when the server or the database can't be reached. */
export default function ErrorPage() {
  return (
    <main className="front" data-at="front">
      <div>
        <h1>Can&apos;t load right now</h1>
        <p>Your numbers are safe. Check your internet and try again.</p>
        <button className="gold" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    </main>
  );
}
