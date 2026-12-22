import { headers } from "next/headers";
import { Suspense } from "react";
import { loadCharacter } from "@/server/characters";
import { ownerEmail } from "@/server/owner";
import { Login } from "@/ui/Login";
import { NotInvited } from "@/ui/NotInvited";
import { Tracker } from "@/ui/Tracker";

export default function Page() {
  return (
    <Suspense fallback={<p className="waking" role="status">Opening your tracker</p>}>
      <Door />
    </Suspense>
  );
}

/** Login, "Not invited yet" or the tracker, depending on who's there. */
async function Door() {
  const email = await ownerEmail(await headers());
  if (!email) return <Login />;
  const start = await loadCharacter(email);
  return start ? <Tracker start={start} email={email} /> : <NotInvited email={email} />;
}
