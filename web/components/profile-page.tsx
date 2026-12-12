"use client";

import { checkGstin, gstinMessage } from "@/lib/gstin";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ProfileMenu } from "@/components/profile-menu";
import { RoleSwitch } from "@/components/role-switch";
import { CATEGORIES, type Category } from "@/lib/agents";
import { api } from "@/lib/market-client";
import type { Account } from "@/lib/market";
import { setLoginKey } from "@/lib/wallet-client";

type Role = "owner" | "vendor";
type Me = { account: Account | null; other: Account | null; role: Role; address: string };

const field =
  "mt-1.5 w-full border-2 border-ink bg-paper-raised px-3 py-2.5 text-base text-ink placeholder:text-ink-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-verified";

function Card({ id, title, hint, children, tone }: { id?: string; title: string; hint?: string; children: React.ReactNode; tone?: "danger" }) {
  return (
    <section id={id} className={`sketch-card sketch-card-sm scroll-mt-6 bg-paper-raised p-5 sm:p-6 ${tone === "danger" ? "!shadow-[5px_5px_0_0_var(--blocked)]" : ""}`}>
      <h2 className={`font-display text-xl font-semibold tracking-[-0.03em] ${tone === "danger" ? "text-blocked" : "text-ink"}`}>{title}</h2>
      {hint && <p className="mt-1 text-sm text-ink-soft">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function ProfilePage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [org, setOrg] = useState("");
  const [contact, setContact] = useState("");
  const [gst, setGst] = useState("");
  const gstCheck = checkGstin(gst);
  const [category, setCategory] = useState<Category>("GENERAL");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sound, setSound] = useState(true);
  const [confirm, setConfirm] = useState("");
  const [dangerError, setDangerError] = useState("");

  useEffect(() => {
    let live = true;
    void (async () => {
      const r = await api<Me>("/api/market/account");
      if (!live) return;
      if (!r.ok || !r.data.account) return router.replace("/welcome?mode=login");
      setMe(r.data);
      setOrg(r.data.account.org);
      setContact(r.data.account.contact);
      setGst(r.data.account.gst ?? "");
      setCategory(r.data.account.category ?? "GENERAL");
      try {
        setSound(localStorage.getItem("pp_sound") !== "off");
      } catch {
        /* storage blocked: keep the default */
      }
    })();
    return () => {
      live = false;
    };
  }, [router]);

  if (!me || !me.account) return <p className="px-6 py-24 text-center font-mono text-sm text-ink-soft">Opening your profile…</p>;
  const role = me.role;
  const home = role === "vendor" ? "/vendor" : "/dashboard";
  const other: Role = role === "owner" ? "vendor" : "owner";
  const account = me.account;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSaved("");
    setError("");
    const r = await api<Account>("/api/market/account", { method: "PATCH", body: { org, contact, gst, category: role === "vendor" ? category : "" } });
    setBusy(false);
    if (r.ok) {
      setMe({ ...me, account: r.data });
      setSaved("Saved. Your new details are live.");
    } else setError(r.error);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(me.address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy. Select the address and copy it by hand.");
    }
  };

  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    try {
      localStorage.setItem("pp_sound", next ? "on" : "off");
    } catch {
      /* preference just will not persist */
    }
  };

  const remove = async () => {
    setDangerError("");
    const r = await api("/api/market/account", { method: "DELETE", body: { confirm } });
    if (r.ok) router.push("/welcome");
    else setDangerError(r.error);
  };

  const signOut = async () => {
    setLoginKey(null);
    await fetch("/api/auth/session", { method: "DELETE" }).catch(() => {});
    router.push(`/welcome?${role === "vendor" ? "role=vendor&" : ""}mode=login`);
  };

  return (
    <>
      <div aria-hidden="true" className="grid-bg pointer-events-none fixed inset-0 -z-10" />
      <header className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <Link href={home} className="text-sm text-ink-soft underline">
          ← Back to {role === "vendor" ? "vendor desk" : "dashboard"}
        </Link>
        <div className="flex items-center gap-3">
          <span className="border border-line px-2.5 py-1 font-mono text-[0.7rem] text-ink-soft">TESTNET · DemoINR has no value</span>
          <ProfileMenu role={role} />
        </div>
      </header>

      <main className="mx-auto max-w-[860px] space-y-6 px-6 pb-24 sm:px-10">
        <div className="flex items-center gap-4">
          <span aria-hidden="true" className="grid h-16 w-16 place-items-center border-[3px] border-ink bg-verified font-display text-3xl text-paper shadow-[4px_4px_0_0_var(--ink)]">
            {account.org.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-0.04em] text-ink">{account.org}</h1>
            <p className="font-mono text-[0.72rem] text-ink-soft uppercase">
              {role === "vendor" ? "Vendor" : "Owner"} · member since {new Date(account.createdAt).toLocaleDateString()}
            </p>
          </div>
        </div>

        <Card id="edit" title="Your details" hint="Change anything and save. Vendors see your business name next to your listings and deliveries.">
          <form onSubmit={save}>
            <label className="block text-sm font-medium text-ink">
              {role === "vendor" ? "Business name" : "Organisation name"}
              <input className={field} value={org} onChange={(e) => setOrg(e.target.value)} maxLength={60} required />
            </label>
            <label className="mt-4 block text-sm font-medium text-ink">
              Your name
              <input className={field} value={contact} onChange={(e) => setContact(e.target.value)} maxLength={60} required />
            </label>
            {role === "vendor" && (
              <label className="mt-4 block text-sm font-medium text-ink">
                What you mainly sell
                <select className={field} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="mt-4 block text-sm font-medium text-ink">
              GST number (GSTIN) <span className="font-normal text-ink-soft">(optional, used on your invoices)</span>
              <input className={`${field} font-mono uppercase`} value={gst} onChange={(e) => setGst(e.target.value)} maxLength={15} autoComplete="off" placeholder="27ABCDE1234F1Z5" aria-describedby="gst-check" />
            </label>
            {gst.trim() && (
              <p id="gst-check" role="status" className={`mt-1 text-xs ${gstCheck.valid ? "text-verified" : "text-review"}`}>
                {gstCheck.valid ? "✓ " : "⚠ "}
                {gstinMessage(gstCheck)}
              </p>
            )}
            {error && <p role="alert" className="mt-3 text-sm text-blocked">{error}</p>}
            {saved && <p role="status" className="mt-3 text-sm text-verified">{saved}</p>}
            <button type="submit" disabled={busy || !org.trim() || !contact.trim()} className="mt-5 border-2 border-ink bg-ink px-5 py-2.5 text-sm font-medium text-paper hover:bg-authority disabled:opacity-40">
              {busy ? "Saving…" : "Save changes"}
            </button>
          </form>
        </Card>

        <Card title="Your wallet" hint="Your wallet is your login. There is no password to remember or reset.">
          <p className="break-all border-2 border-ink bg-paper px-3 py-2.5 font-mono text-sm text-ink">{me.address}</p>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
            <button type="button" onClick={copy} className="border-2 border-ink bg-paper-raised px-3 py-1.5 font-medium text-ink hover:bg-ink hover:text-paper">
              {copied ? "Copied ✓" : "Copy address"}
            </button>
            <span className="font-mono text-[0.72rem] text-ink-soft">Base Sepolia testnet · sessions last 8 hours</span>
          </div>
        </Card>

        <Card title="Your two sides" hint="One wallet can buy with agents and sell services. Switch any time with one click.">
          <ul className="divide-y divide-line border-y border-line text-sm">
            {([
              ["owner", "Owner", "Create agents and buy from vendors"],
              ["vendor", "Vendor", "List services and get paid by agents"],
            ] as const).map(([r, label, line]) => {
              const exists = r === role ? true : !!me.other;
              const org = r === role ? account.org : me.other?.org;
              return (
                <li key={r} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span>
                    <span className="font-medium text-ink">{label}</span>
                    {r === role && <span className="ml-2 border border-verified px-1.5 py-0.5 font-mono text-[0.65rem] text-verified uppercase">you are here</span>}
                    <span className="block text-ink-soft">{exists ? `${org} · ${line}` : `Not set up yet · ${line}`}</span>
                  </span>
                  {r === other && <RoleSwitch role={role} />}
                </li>
              );
            })}
          </ul>
        </Card>

        <Card title="Preferences">
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm text-ink">
              <strong>Guardian speaks replies aloud</strong>
              <span className="block text-ink-soft">Turn this off if you only want to read the voice agent&apos;s answers.</span>
            </span>
            <button type="button" role="switch" aria-checked={sound} onClick={toggleSound} className={`relative h-8 w-14 shrink-0 border-2 border-ink transition-colors ${sound ? "bg-verified" : "bg-paper"}`}>
              <span className={`absolute top-0.5 h-6 w-6 border-2 border-ink bg-paper-raised transition-all ${sound ? "left-[1.6rem]" : "left-0.5"}`} />
              <span className="sr-only">{sound ? "On" : "Off"}</span>
            </button>
          </div>
        </Card>

        <Card title="Your data" hint="A copy of everything this side of your account holds: details, agents or services, orders and activity.">
          <a href="/api/market/export" download className="inline-block border-2 border-ink bg-paper-raised px-4 py-2.5 text-sm font-medium text-ink hover:bg-ink hover:text-paper">
            Download my data (JSON)
          </a>
        </Card>

        <Card title="Session">
          <button type="button" onClick={signOut} className="border-2 border-ink bg-paper-raised px-4 py-2.5 text-sm font-medium text-ink hover:bg-ink hover:text-paper">
            Sign out
          </button>
        </Card>

        <Card tone="danger" title={`Delete my ${role} side`} hint="Removes your details and your agents or listings from this side. Finished orders stay as a record for the other party. You cannot delete while money is in escrow.">
          <label className="block text-sm font-medium text-ink">
            Type DELETE to confirm
            <input className={field} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
          </label>
          {dangerError && <p role="alert" className="mt-3 text-sm text-blocked">{dangerError}</p>}
          <button type="button" disabled={confirm !== "DELETE"} onClick={remove} className="mt-4 border-2 border-blocked bg-blocked px-4 py-2.5 text-sm font-medium text-paper disabled:opacity-40">
            Delete my {role} side
          </button>
        </Card>
      </main>
    </>
  );
}
