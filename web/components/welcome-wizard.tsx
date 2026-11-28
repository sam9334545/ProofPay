"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

type Step = 0 | 1 | 2;
type Mode = "signup" | "login";

const STEPS = ["Connect", "About you", "Ready"];

const field =
  "mt-2 w-full border border-line-strong bg-paper-raised px-4 py-3 text-base text-ink placeholder:text-ink-soft/60 focus-visible:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const primary =
  "bg-ink px-6 py-3.5 text-sm font-medium text-paper transition-colors hover:bg-authority focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40";

type Eip1193 = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  isMetaMask?: boolean;
  providers?: Eip1193[];
};
declare global {
  interface Window {
    ethereum?: Eip1193;
  }
}

/**
 * Finds MetaMask by its reverse-DNS id (EIP-6963), which lookalike wallets can't claim.
 * Falls back to window.ethereum when the wallet doesn't announce itself.
 */
function findMetaMask(): Promise<Eip1193 | undefined> {
  return new Promise((resolve) => {
    let found: Eip1193 | undefined;
    const onAnnounce = (e: Event) => {
      const { info, provider } = (e as CustomEvent<{ info: { rdns: string }; provider: Eip1193 }>).detail;
      if (info.rdns === "io.metamask" || info.rdns === "io.metamask.flask") found = provider;
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
      const legacy = window.ethereum;
      resolve(found ?? legacy?.providers?.find((p) => p.isMetaMask) ?? legacy);
    }, 250);
  });
}

const BASE_SEPOLIA = "0x14a34"; // chain 84532, the testnet ProofPay is limited to

async function switchToBaseSepolia(eth: Eip1193) {
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: BASE_SEPOLIA }] });
  } catch (err) {
    // 4902: the wallet doesn't know the network yet, so offer to add it. MetaMask often nests that code.
    const e = err as { code?: number; data?: { originalError?: { code?: number } } };
    if (e.code !== 4902 && e.data?.originalError?.code !== 4902 && e.code !== -32603) throw err;
    await eth.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: BASE_SEPOLIA,
          chainName: "Base Sepolia",
          nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: ["https://sepolia.base.org"],
          blockExplorerUrls: ["https://sepolia.basescan.org"],
        },
      ],
    });
  }
}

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
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signup");
  const [signedIn, setSignedIn] = useState("");
  const [step, setStep] = useState<Step>(0);
  const [address, setAddress] = useState("");
  const [org, setOrg] = useState("");
  const [name, setName] = useState("");
  const [gst, setGst] = useState("");

  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState("");

  // Already signed in on this browser. Sign-up skips past the wallet step; log-in offers to continue.
  useEffect(() => {
    const wantsLogin = new URLSearchParams(window.location.search).get("mode") === "login";
    if (wantsLogin) setMode("login");
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((d: { address: string | null }) => {
        if (!d.address) return;
        setSignedIn(d.address);
        if (!wantsLogin) {
          setAddress(d.address);
          setStep(1);
        }
      })
      .catch(() => {});
  }, []);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError("");
    window.history.replaceState(null, "", next === "login" ? "/welcome?mode=login" : "/welcome");
  };

  const signOut = async () => {
    await fetch("/api/auth/session", { method: "DELETE" }).catch(() => {});
    setSignedIn("");
  };

  const useDemoWallet = async () => {
    setError("");
    setBusy(true);
    try {
      // A real signed session for a throwaway address, so the dashboard and voice routes stay behind a login.
      const r = await fetch("/api/auth/demo", { method: "POST" });
      if (!r.ok) throw new Error("demo");
      const { address: demoAddr } = (await r.json()) as { address: string };
      setDemo(true);
      setAddress(demoAddr);
      if (mode === "login") return router.push("/dashboard");
      setStep(1);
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
        body: JSON.stringify({ signature }),
      });
      if (!verified.ok) throw new Error("verify");
      const { address: signedIn } = (await verified.json()) as { address: string };
      setAddress(signedIn);
      if (mode === "login") {
        router.push("/dashboard");
        return;
      }
      setStep(1);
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
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (org.trim() && name.trim()) setStep(2);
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
                  {m === "signup" ? "Sign up" : "Log in"}
                </button>
              ))}
            </div>
            <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-0.035em] text-ink">
              {mode === "login" ? "Welcome back" : "Welcome to ProofPay"}
            </h1>
            <p className="mt-3 text-ink-soft">
              {mode === "login"
                ? "Log in with the same wallet you signed up with. There is no password."
                : "Sign in with MetaMask. Your wallet is your identity here, so there is no password to make."}
            </p>
            {mode === "login" && signedIn && (
              <div className="mt-6 border-2 border-ink bg-[#e3f4ec] p-4">
                <p className="font-mono text-[0.72rem] text-ink-soft">You are already logged in as {short(signedIn)}</p>
                <Link href="/dashboard" className={`${primary} mt-3 block text-center`}>
                  Go to your dashboard
                </Link>
                <button type="button" onClick={signOut} className="mt-3 w-full text-center text-sm text-ink-soft underline">
                  Not you? Log out
                </button>
              </div>
            )}
            <button type="button" onClick={connect} disabled={busy} className={`${primary} mt-7 w-full`}>
              {busy ? "Waiting for MetaMask…" : mode === "login" ? "Log in with MetaMask" : "Connect MetaMask"}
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
              onClick={useDemoWallet}
              className="mt-3 w-full border border-line-strong bg-paper-raised px-6 py-3.5 text-sm font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              No MetaMask? Use a demo wallet
            </button>
            {mode === "login" && (
              <p className="mt-2 text-xs text-ink-soft">A demo wallet is new each time, so earlier demo agents will not be there.</p>
            )}
            <p className="mt-4 font-mono text-[0.7rem] text-ink-soft">
              Base Sepolia testnet · signing in costs nothing and moves no funds · DemoUSD has no value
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
              Tell us who you are
            </h1>
            <p className="mt-3 font-mono text-[0.72rem] text-ink-soft">
              Wallet {short(address)} {demo ? "· SIMULATED demo wallet" : "connected"}
            </p>

            <label className="mt-6 block text-sm font-medium text-ink">
              Organisation name
              <input
                className={field}
                value={org}
                onChange={(e) => setOrg(e.target.value)}
                placeholder="Acme Pvt Ltd"
                autoComplete="organization"
                required
                autoFocus
              />
            </label>
            <label className="mt-5 block text-sm font-medium text-ink">
              Your name
              <input
                className={field}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Priya Sharma"
                autoComplete="name"
                required
              />
            </label>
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

            <button type="submit" disabled={!org.trim() || !name.trim()} className={`${primary} mt-7 w-full`}>
              Continue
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
                <dt className="text-ink-soft">Organisation</dt>
                <dd className="text-ink">{org}</dd>
              </div>
              <div className="flex justify-between py-3">
                <dt className="text-ink-soft">Wallet</dt>
                <dd className="font-mono text-ink">
                  {short(address)}
                  {demo && <span className="ml-2 text-ink-soft">SIMULATED</span>}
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
              Next you create agents and set what each one may spend. No funds move at any step.
            </p>
            <Link href="/dashboard" className={`${primary} mt-7 block text-center`}>
              Open your dashboard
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
