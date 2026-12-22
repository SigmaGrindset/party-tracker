import { useEffect, useRef, useState } from "react";
import { logOut } from "@/client/login";

export function AccountMenu({ email, onFail }: { email: string; onFail: () => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  async function leave() {
    if (await logOut()) return window.location.reload();
    setOpen(false);
    onFail();
  }

  return (
    <>
      <button ref={button} className="me" aria-label="Account" aria-expanded={open} onClick={() => setOpen(!open)}>
        {email[0].toUpperCase()}
      </button>
      {open && (
        <div ref={menu} className="menu">
          <b>Logged in as</b>
          <span>{email}</span>
          <button className="quiet" onClick={leave}>
            Log out
          </button>
        </div>
      )}
    </>
  );
}
