import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy | Tiny Hut",
  description: "What Tiny Hut keeps about you, and how to have it deleted.",
};

/** Google asks for this page before anyone who isn't on the test list can log in. */
export default function PrivacyPage() {
  return (
    <main className="paper" data-at="app">
      <h1>Privacy</h1>
      <div className="panel">
        <p>
          Tiny Hut keeps track of your D&amp;D character&apos;s spell slots, hit dice and abilities. It has no ads and
          no trackers, and your data is never sold.
        </p>
        <h2>What&apos;s kept</h2>
        <ul>
          <li>
            From Google, when you log in: your name, your email address, a link to your profile picture, and a key that
            lets Tiny Hut read those details and nothing else in your Google account.
          </li>
          <li>For each login: when it was, your IP address, and which browser you used.</li>
          <li>For your character: the numbers and notes you save.</li>
        </ul>
        <h2>What it&apos;s for</h2>
        <p>Only to log you in and show your character on all your devices.</p>
        <h2>Where it is and who can see it</h2>
        <p>
          The site runs on Vercel, and your data is in a Neon database in Frankfurt, Germany. The person who runs Tiny
          Hut can see what&apos;s in the database. Other players can&apos;t see your character.
        </p>
        <h2>On your device</h2>
        <p>
          Cookies are only used to log you in. Taps and notes that aren&apos;t saved yet wait in your browser until they
          are.
        </p>
        <h2>Deleting it</h2>
        <p>
          Ask the person who invited you, or{" "}
          <a href="https://github.com/SigmaGrindset/party-tracker/issues">open an issue on GitHub</a>, and everything
          above gets deleted.
        </p>
        <p className="count">Last changed on 22 December 2026</p>
      </div>
      <Link className="quiet" href="/">
        Back to Tiny Hut
      </Link>
    </main>
  );
}
