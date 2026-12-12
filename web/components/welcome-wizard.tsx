"use client";

import { useT, LangToggle } from "@/lib/i18n";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { CATEGORIES, type Category } from "@/lib/agents";
import { promptGuideAfterLogin } from "@/components/guardian-guide";
import { demoAccount, loginAccount, setLoginKey, findMetaMask, switchToBaseSepolia } from "@/lib/wallet-client";

type Step = 0 | 1 | 2;
type Mode = "signup" | "login";
type Role = "owner" | "vendor";

const STEPS = ["Connect", "About you", "Ready"];

const field =
  "mt-2 w-full border border-line-strong bg-paper-raised px-4 py-3 text-base text-ink placeholder:text-ink-soft/60 focus-visible:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const primary =
  "bg-ink px-6 py-3.5 text-sm font-medium text-paper transition-colors hover:bg-authority focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40";

const toHex = (text: string) =>
  "0x" + Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, "0")).join("");

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Plain name chips with a monogram. Deliberately not the brands' own logos: nothing here is live or partnered. */
function Chips({ title, items, soon = false }: { title: string; items: string[]; soon?: boolean }) {
  return (
    <div>
      <p className="font-mono text-[0.68rem] tracking-wide text-ink-soft uppercase">{title}</p>
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {items.map((name) => (
          <li
            key={name}
            className={`flex items-center gap-2 border px-2.5 py-1.5 text-xs text-ink-soft ${
              soon ? "border-dashed border-line-strong" : "border-line"
            }`}
          >
            <span aria-hidden="true" className="flex h-4 w-4 items-center justify-center bg-line font-mono text-[0.6rem] text-ink">
              {name[0]}
            </span>
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WelcomeWizard() {
  const t = useT();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signup");
  const [role, setRole] = useState<Role>("owner");
  const [notice, setNotice] = useState("");
  const [category, setCategory] = useState<Category>("DATA_PROCESSING");
  const [signedIn, setSignedIn] = useState<{ address: string; role: Role } | null>(null);
  const [step, setStep] = useState<Step>(0);
  const [address, setAddress] = useState("");
  const [org, setOrg] = useState("");
  const [name, setName] = useState("");
  const [gst, setGst] = useState("");

  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState("");

  const home = role === "vendor" ? "/vendor" : "/dashboard";

  // Already signed in on this browser. Sign-up skips past the wallet step; log-in offers to continue.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const wantsLogin = q.get("mode") === "login";
    const wantedRole: Role = q.get("role") === "vendor" ? "vendor" : "owner";
    const frame = requestAnimationFrame(() => {
      setRole(wantedRole);
      if (wantsLogin) setMode("login");
    });
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then(async (d: { address: string | null; role: Role | null }) => {
        if (!d.address || !d.role) return;
        const acc = await fetch("/api/market/account").then((x) => x.json()).catch(() => null);
        // Only offer "continue" when this session really has an account for its role.
        if (acc?.account) setSignedIn({ address: d.address, role: d.role });
        if (wantsLogin || d.role !== wantedRole) return;
        if (acc?.account) return router.replace(wantedRole === "vendor" ? "/vendor" : "/dashboard");
        setAddress(d.address);
        setStep(1);
      })
      .catch(() => {});
    return () => cancelAnimationFrame(frame);
  }, [router]);

  const urlFor = (m: Mode, r: Role) => {
    const q = new URLSearchParams();
    if (r === "vendor") q.set("role", "vendor");
    if (m === "login") q.set("mode", "login");
    return `/welcome${q.size ? `?${q}` : ""}`;
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError("");
    setNotice("");
    window.history.replaceState(null, "", urlFor(next, role));
  };

  const switchRole = (next: Role) => {
    setRole(next);
    setError("");
    setNotice("");
    window.history.replaceState(null, "", urlFor(mode, next));
  };

  const signOut = async () => {
    setLoginKey(null);
    await fetch("/api/auth/session", { method: "DELETE" }).catch(() => {});
    setSignedIn(null);
  };

  // After any successful sign-in: carry on to the dashboard if this wallet already has an account for the role.
  const afterSignIn = async (walletAddr: string) => {
    setAddress(walletAddr);
    const r = await fetch("/api/market/account").then((x) => x.json()).catch(() => null);
    if (r?.account) {
      promptGuideAfterLogin();
      return router.push(home);
    }
    if (mode === "login") {
      setMode("signup");
      setNotice(`We could not find a ${role} account for this wallet, so let's create one.`);
    }
    setStep(1);
  };

  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");

  const withPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    const r = await fetch("/api/auth/password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode, username: loginId, password }) });
    const data = (await r.json().catch(() => ({}))) as { key?: string; error?: string };
    setBusy(false);
    if (!r.ok || !data.key) return setError(data.error ?? "Could not sign you in.");
    setLoginKey(data.key);
    setPassword("");
    await walletSignIn(loginAccount());
  };

  const useDemoWallet = () => {
    setLoginKey(null);
    return walletSignIn(demoAccount(true));
  };

  const walletSignIn = async (acct: ReturnType<typeof demoAccount>) => {
    setError("");
    setBusy(true);
    try {
      // A test-only wallet kept in this browser. It signs in exactly like MetaMask does, so the server cannot tell the difference.
      if (!acct) throw new Error("no key");
      const challenge = await fetch("/api/auth/challenge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: acct.address }) });
      if (!challenge.ok) throw new Error("challenge");
      const { message } = (await challenge.json()) as { message: string };
      const signature = await acct.signMessage({ message });
      const verified = await fetch("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signature, role }) });
      if (!verified.ok) throw new Error("verify");
      const { address: walletAddr } = (await verified.json()) as { address: string };
      setDemo(true);
      await afterSignIn(walletAddr);
    } catch {
      setError("Could not start the demo wallet. Please try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  const connect = async () => {
    setError("");
    const eth = await findMetaMask();
    if (!eth) {
      setError("MetaMask was not found. Install it, then reload this page.");
      return;
    }
    setBusy(true);
    let at = "connect";
    try {
      // Sign first, switch network after: some MetaMask versions drop signing permission when a site switches network mid-login.
      const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      const account = accounts[0];
      at = "challenge";
      const challenge = await fetch("/api/auth/challenge", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address: account }),
      });
      if (!challenge.ok) throw new Error("challenge");
      const { message } = (await challenge.json()) as { message: string };
      at = "sign";
      const sign = (account: string) =>
        eth.request({ method: "personal_sign", params: [toHex(message), account] }) as Promise<string>;
      let signature: string;
      try {
        signature = await sign(account);
      } catch (err) {
        // 4100: the wallet no longer treats this account as authorised for the site. Ask again, then retry once.
        if ((err as { code?: number }).code !== 4100) throw err;
        const again = (await eth.request({ method: "eth_requestAccounts" })) as string[];
        if (again[0]?.toLowerCase() !== account.toLowerCase()) throw err;
        signature = await sign(account);
      }
      at = "verify";
      const verified = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ signature, role }),
      });
      if (!verified.ok) throw new Error("verify");
      const { address: walletAddr } = (await verified.json()) as { address: string };
      await afterSignIn(walletAddr);
      // Signed in. Moving the wallet to the testnet is a courtesy, so a refusal here doesn't undo the login.
      switchToBaseSepolia(eth).catch(() => {});
    } catch (err) {
      const { code, message } = err as { code?: number; message?: string };
      console.warn("ProofPay sign-in failed at", at, err);
      setError(
        code === 4001
          ? "You cancelled in MetaMask. Nothing was signed."
          : code === -32002
            ? "MetaMask already has a request open. Click the MetaMask icon, finish or reject it, then try again."
            : code === 4100
              ? "MetaMask has not authorised this site. Open MetaMask, go to Connected sites, remove localhost, then reload and try again. If you use other wallet extensions, turn them off for now."
              : `Could not sign in (step: ${at}${code ? `, code ${code}` : ""}${message ? `: ${message.slice(0, 90)}` : ""}).`
      );
    } finally {
      setBusy(false);
    }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!org.trim() || !name.trim() || busy) return;
    setError("");
    setBusy(true);
    try {
      const r = await fetch("/api/market/account", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ org, contact: name, gst, category: role === "vendor" ? category : "" }),
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      // 409: this wallet already has the account, so just carry on.
      if (!r.ok && r.status !== 409) throw new Error(d.error || "Could not create your account.");
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create your account.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full max-w-lg">
      {mode === "signup" && (
      <ol className="mb-8 flex items-center gap-3 font-mono text-[0.72rem] text-ink-soft" aria-label="Progress">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === step ? "step" : undefined} className="flex flex-1 flex-col gap-2">
            <span className={`h-px w-full ${i <= step ? "bg-ink" : "bg-line-strong"}`} />
            <span className={i === step ? "text-ink" : ""}>
              {i + 1} · {label}
            </span>
          </li>
        ))}
      </ol>
      )}

      <div className="sketch-card relative bg-paper-raised p-7 sm:p-9">
        <span aria-hidden="true" className="sketch-tape" />
        {step === 0 && (
          <>
            <div role="radiogroup" aria-label="I am a" className="mb-4 grid grid-cols-2 gap-2 text-sm">
              {([
                ["owner", "I buy with agents", "Owner"],
                ["vendor", "I sell services", "Vendor"],
              ] as const).map(([r, line, name]) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  data-guide={r === "owner" ? "role-owner" : undefined}
                  aria-checked={role === r}
                  onClick={() => switchRole(r)}
                  className={`border-2 border-ink px-3 py-2.5 text-left transition-colors ${role === r ? "bg-verified text-paper" : "bg-paper-raised text-ink hover:bg-paper"}`}
                >
                  <span className="block font-mono text-[0.68rem] uppercase opacity-80">{name}</span>
                  <span className="block font-medium">{line}</span>
                </button>
              ))}
            </div>
            <div className="mb-4 flex justify-end"><LangToggle /></div>
            <div role="tablist" aria-label="Sign up or log in" className="mb-6 grid grid-cols-2 border-2 border-ink text-sm font-medium">
              {(["signup", "login"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => switchMode(m)}
                  className={`px-4 py-2.5 transition-colors ${mode === m ? "bg-ink text-paper" : "bg-paper-raised text-ink hover:bg-paper"}`}
                >
                  {m === "signup" ? t("Sign up") : t("Log in")}
                </button>
              ))}
            </div>
            <form onSubmit={withPassword} aria-label="ID and password" className="mb-6 space-y-3">
              <label className="block text-sm font-medium text-ink">
                Your ID
                <input className="mt-1 w-full border-2 border-ink bg-paper-raised px-3 py-2.5 text-base text-ink" data-guide="login-id" value={loginId} onChange={(e) => setLoginId(e.target.value)} autoComplete="username" maxLength={30} placeholder="sharma.traders" required />
              </label>
              <label className="block text-sm font-medium text-ink">
                Password
                <input type="password" data-guide="login-pass" className="mt-1 w-full border-2 border-ink bg-paper-raised px-3 py-2.5 text-base text-ink" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={8} maxLength={100} required />
              </label>
              <button data-guide="login-go" type="submit" disabled={busy} className="w-full border-2 border-ink bg-ink px-5 py-3 text-sm font-semibold text-paper disabled:opacity-50">
                {mode === "login" ? "Log in" : "Create my account"}
              </button>
              {error && <p role="alert" className="text-sm text-blocked">{error}</p>}
              <p className="text-center text-xs text-ink-soft">or use a wallet below</p>
            </form>
            <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-0.035em] text-ink">
              {mode === "login" ? (role === "vendor" ? t("Vendor log in") : t("Welcome back")) : role === "vendor" ? t("Sell on ProofPay") : t("Welcome to ProofPay")}
            </h1>
            <p className="mt-3 text-ink-soft">
              {mode === "login"
                ? t("Log in with the same wallet you signed up with. There is no password.")
                : role === "vendor"
                  ? t("Get paid by AI agents that are proven to be authorized. Sign in with MetaMask: your wallet is your identity, there is no password.")
                  : t("Sign in with MetaMask. Your wallet is your identity here, so there is no password to make.")}
            </p>
            {notice && <p role="status" className="mt-4 border-2 border-ink bg-[#e3f4ec] px-3 py-2 text-sm text-ink">{notice}</p>}
            {mode === "login" && signedIn && signedIn.role === role && (
              <div className="mt-6 border-2 border-ink bg-[#e3f4ec] p-4">
                <p className="font-mono text-[0.72rem] text-ink-soft">You are already logged in as {short(signedIn.address)}</p>
                <Link href={home} data-guide="go-dashboard" className={`${primary} mt-3 block text-center`}>
                  {role === "vendor" ? t("Go to your vendor dashboard") : t("Go to your dashboard")}
                </Link>
                <button type="button" onClick={signOut} className="mt-3 w-full text-center text-sm text-ink-soft underline">
                  {t("Not you? Log out")}
                </button>
              </div>
            )}
            <button type="button" data-guide="metamask" onClick={connect} disabled={busy} className={`${primary} mt-7 w-full`}>
              {busy ? t("Waiting for MetaMask…") : mode === "login" ? t("Log in with MetaMask") : t("Connect MetaMask")}
            </button>
            {error && (
              <p role="alert" className="mt-3 text-sm text-blocked">
                {error}{" "}
                {error.startsWith("MetaMask was not found") && (
                  <a href="https://metamask.io/download" target="_blank" rel="noreferrer" className="underline">
                    Get MetaMask
                  </a>
                )}
              </p>
            )}
            <button
              type="button"
              data-guide="demo-wallet"
              onClick={useDemoWallet}
              className="mt-3 w-full border border-line-strong bg-paper-raised px-6 py-3.5 text-sm font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {t("No MetaMask? Use a demo wallet")}
            </button>
            <p className="mt-2 text-xs text-ink-soft">{t("A demo wallet is a test-only key kept in this browser. Never send real money to it.")}</p>
            {mode === "login" && (
              <p className="mt-2 text-xs text-ink-soft">{t("Your demo wallet stays in this browser, so you can log back in to the same account.")}</p>
            )}
            <p className="mt-4 font-mono text-[0.7rem] text-ink-soft">
              {t("Base Sepolia testnet · signing in costs nothing and moves no funds · DemoINR has no value")}
            </p>

            <div className="mt-7 space-y-5 border-t border-line pt-6">
              <Chips title="Wallets · next" items={["MetaMask", "Coinbase Wallet", "WalletConnect"]} />
              <Chips title="India · coming soon" items={["UPI", "PhonePe", "Paytm", "Google Pay", "Razorpay"]} soon />
              <p className="text-[0.7rem] leading-relaxed text-ink-soft">
                Not live and not endorsed by these brands. Shown to indicate where ProofPay is heading.
              </p>
            </div>
          </>
        )}

        {step === 1 && (
          <form onSubmit={submit}>
            <button type="button" onClick={() => setStep(0)} className="mb-5 text-sm text-ink-soft underline">
              ← Back
            </button>
            <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-0.035em] text-ink">
              {role === "vendor" ? "Tell us about your business" : "Tell us who you are"}
            </h1>
            <p className="mt-3 font-mono text-[0.72rem] text-ink-soft">
              Wallet {short(address)} {demo ? "· demo wallet" : "connected"}
            </p>

            <label className="mt-6 block text-sm font-medium text-ink">
              {role === "vendor" ? "Business name" : "Organisation name"}
              <input
                data-guide="wizard-org"
                className={field}
                value={org}
                onChange={(e) => setOrg(e.target.value)}
                placeholder={role === "vendor" ? "CleanCo Data Services" : "Acme Pvt Ltd"}
                autoComplete="organization"
                required
                autoFocus
              />
            </label>
            <label className="mt-5 block text-sm font-medium text-ink">
              Your name
              <input
                data-guide="wizard-name"
                className={field}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Priya Sharma"
                autoComplete="name"
                required
              />
            </label>
            {role === "vendor" && (
              <label className="mt-5 block text-sm font-medium text-ink">
                What do you mainly sell?
                <select className={field} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="mt-5 block text-sm font-medium text-ink">
              GST number <span className="font-normal text-ink-soft">(optional)</span>
              <input
                className={`${field} font-mono uppercase`}
                value={gst}
                onChange={(e) => setGst(e.target.value)}
                placeholder="Skip for now"
                maxLength={15}
                autoComplete="off"
              />
            </label>
            <p className="mt-2 text-xs text-ink-soft">Demo only. Not checked and not stored.</p>

            {error && (
              <p role="alert" className="mt-4 text-sm text-blocked">
                {error}
              </p>
            )}
            <button type="submit" data-guide="wizard-continue" disabled={!org.trim() || !name.trim() || busy} className={`${primary} mt-7 w-full`}>
              {busy ? t("Creating your account…") : t("Continue")}
            </button>
          </form>
        )}

        {step === 2 && (
          <>
            <button type="button" onClick={() => setStep(1)} className="mb-5 text-sm text-ink-soft underline">
              ← Back
            </button>
            <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-0.035em] text-ink">
              You&apos;re in, {name.trim().split(" ")[0]}
            </h1>
            <dl className="mt-6 divide-y divide-line border-y border-line text-sm">
              <div className="flex justify-between py-3">
                <dt className="text-ink-soft">{role === "vendor" ? "Business" : "Organisation"}</dt>
                <dd className="text-ink">{org}</dd>
              </div>
              <div className="flex justify-between py-3">
                <dt className="text-ink-soft">Wallet</dt>
                <dd className="font-mono text-ink">
                  {short(address)}
                  
                </dd>
              </div>
              {gst.trim() && (
                <div className="flex justify-between py-3">
                  <dt className="text-ink-soft">GST</dt>
                  <dd className="font-mono text-ink uppercase">{gst}</dd>
                </div>
              )}
            </dl>
            <p className="mt-5 text-ink-soft">
              {role === "vendor"
                ? "Next you list what you sell and answer requests from agents. No funds move at any step."
                : "Next you create agents and set what each one may spend. No funds move at any step."}
            </p>
            <Link href={home} data-guide="wizard-open" onClick={() => promptGuideAfterLogin()} className={`${primary} mt-7 block text-center`}>
              {role === "vendor" ? t("Open your vendor dashboard") : t("Open your dashboard")}
            </Link>
            <Link href="/" className="mt-4 block text-center text-sm text-ink-soft underline">
              Back to the site
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
