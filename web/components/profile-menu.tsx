"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { RoleSwitch } from "@/components/role-switch";
import { api } from "@/lib/market-client";
import type { Account } from "@/lib/market";
import { setLoginKey } from "@/lib/wallet-client";

type Role = "owner" | "vendor";

/** The profile button in the top-left corner: who you are, plus the things you need most. */
export function ProfileMenu({ role }: { role: Role }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    void api<{ account: Account | null }>("/api/market/account").then((r) => live && r.ok && setAccount(r.data.account));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const signOut = async () => {
    setLoginKey(null);
    await fetch("/api/auth/session", { method: "DELETE" }).catch(() => {});
    router.push(`/welcome?${role === "vendor" ? "role=vendor&" : ""}mode=login`);
  };

  const name = account?.org || (role === "vendor" ? "Vendor" : "Owner");
  const label = `Profile menu for ${name}`;
  const item = "block w-full px-4 py-2.5 text-left text-sm text-ink hover:bg-paper";

  return (
    <div ref={box} className="relative font-sans">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={name}
        className="group relative grid h-12 w-12 place-items-center rounded-full border-[3px] border-ink bg-[#e3f4ec] shadow-[3px_3px_0_0_var(--verified)] transition-transform hover:-translate-y-0.5 hover:shadow-[4px_5px_0_0_var(--verified)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-verified"
      >
        <span aria-hidden="true" className="avatar-ring pointer-events-none absolute -inset-1 rounded-full border-2 border-verified" />
        <svg aria-hidden="true" viewBox="0 0 44 44" className="avatar-bob h-full w-full overflow-hidden rounded-full">
          <line x1="22" y1="12" x2="22" y2="16" stroke="#111318" strokeWidth="2.2" strokeLinecap="round" />
          <circle className="avatar-glow" cx="22" cy="9.5" r="3" fill="#0fa968" stroke="#111318" strokeWidth="1.8" />
          <circle cx="22" cy="27" r="12.5" fill="#ffffff" stroke="#111318" strokeWidth="2.4" />
          <circle cx="9.6" cy="27" r="2.4" fill="#0fa968" stroke="#111318" strokeWidth="1.6" />
          <circle cx="34.4" cy="27" r="2.4" fill="#0fa968" stroke="#111318" strokeWidth="1.6" />
          <g className="avatar-eyes">
            <circle cx="17.2" cy="25.5" r="4.2" fill="#ffffff" stroke="#111318" strokeWidth="1.8" />
            <circle cx="26.8" cy="25.5" r="4.2" fill="#ffffff" stroke="#111318" strokeWidth="1.8" />
            <circle className="avatar-pupil" cx="17.2" cy="25.5" r="1.7" fill="#111318" />
            <circle className="avatar-pupil" cx="26.8" cy="25.5" r="1.7" fill="#111318" />
          </g>
          <circle cx="13.6" cy="32" r="1.8" fill="#0fa968" opacity="0.3" />
          <circle cx="30.4" cy="32" r="1.8" fill="#0fa968" opacity="0.3" />
          <path d="M18.4 32.4q3.6 2.8 7.2 0" fill="none" stroke="#111318" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>

      {open && (
        <div role="menu" className="absolute top-full right-0 z-50 mt-3 w-64 border-[3px] border-ink bg-paper-raised shadow-[5px_5px_0_0_var(--verified)]">
          <div className="border-b-2 border-ink px-4 py-3">
            <p className="truncate font-display text-base font-semibold text-ink">{account?.org ?? "Your account"}</p>
            <p className="truncate text-xs text-ink-soft">{account?.contact}</p>
            <p className="mt-1 font-mono text-[0.65rem] text-ink-soft uppercase">{role === "vendor" ? "Vendor side" : "Owner side"}</p>
          </div>
          <Link role="menuitem" href="/profile" className={item} onClick={() => setOpen(false)}>
            My profile and settings
          </Link>
          <Link role="menuitem" href="/profile#edit" className={item} onClick={() => setOpen(false)}>
            Edit my details
          </Link>
          <Link role="menuitem" href={role === "vendor" ? "/vendor" : "/dashboard"} className={item} onClick={() => setOpen(false)}>
            {role === "vendor" ? "Vendor desk" : "Owner dashboard"}
          </Link>
          <div className="border-t border-line px-4 py-2.5">
            <RoleSwitch role={role} />
          </div>
          <button type="button" role="menuitem" onClick={signOut} className={`${item} border-t border-line text-blocked`}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
