# Connect the deployed ProofPay app to its Base Sepolia contracts

Give this file to your Claude and say: **"Read this file and guide me through it, one step at a time."**

---

## Instructions for the assistant reading this

You are helping a developer who has already deployed the ProofPay web app (front end and back end are one Next.js app in `web/`). The smart contracts are **already deployed**. The job is only to configure the hosting environment, redeploy and verify.

- **Do not deploy contracts again** and do not edit contract addresses.
- **Never ask the user to paste a private key into the chat**, never print one, and never put one in a file that gets committed. They type keys straight into the hosting dashboard.
- Go one step at a time and wait for the user to confirm each.
- Do not claim a step worked until the verification in step 4 shows it.

Facts:

| Item | Value |
|---|---|
| Repository | `https://github.com/sam9334545/ProofPay` |
| App folder (hosting "Root Directory") | `web` |
| Live site | `https://proof-pay-psi.vercel.app` (confirm this is the one you manage) |
| Network | Base Sepolia, chain ID `84532` (a free test network, set in code, no variable needed) |
| Guardian address (public) | `0xe03287043fB6c7C4Db62E8EBAdCFfDc77b4B644C` |
| Relayer address (public, pays gas) | `0x8Fc6286043B6F350B4A546dAB46c67c910aAB1Ce` |

## Step 1: Add the six contract addresses

In the hosting dashboard (Vercel: project, then **Settings**, then **Environment Variables**), add these for **Production** (and Preview if used). They are public. Vercel can import them if the whole block is pasted at once.

```
NEXT_PUBLIC_DEMO_USD_ADDRESS=0x65d3ef31ed0d1ebafeb43758fce23e904e10db10
NEXT_PUBLIC_AGENT_REGISTRY_ADDRESS=0x5739364508c6412b46b68d237cb26f2c96c8989c
NEXT_PUBLIC_MISSION_REGISTRY_ADDRESS=0xd4b08cd65500757b43ce6bb613ed36e73f72ee6f
NEXT_PUBLIC_PROOF_PAY_ESCROW_ADDRESS=0xf498eb93dad4ff8a376b050ca7c0b912a7022202
NEXT_PUBLIC_ANCHOR_LOG_ADDRESS=0x0824924abf25cc9e7eedf17e7429e7f9cb5ff898
NEXT_PUBLIC_REPUTATION_REGISTRY_ADDRESS=0x8dda5c0de8407343e66033bb308e5698e87057e2
```

## Step 2: Add the two secret keys

The project owner sends these privately. Add each as a **Sensitive / Secret** variable. Each is `0x` followed by 64 hexadecimal characters.

| Name | Used for |
|---|---|
| `GUARDIAN_PRIVATE_KEY` | Signs the Guardian's approvals. Must match the Guardian address above. |
| `ANCHOR_PRIVATE_KEY` | Server wallet that pays gas for on-chain actions. Must match the relayer address above. |

The two keys must be different. Neither name may start with `NEXT_PUBLIC_`, which would expose it to browsers.

Also check these already exist (the app needs them regardless of contracts): `DATABASE_URL`, `AUTH_SECRET`, `AGENT_KEY_SECRET`. Do **not** change `AGENT_KEY_SECRET` if it is already set: stored agent keys would stop decrypting.

Optional: `CONTRACT_RPC_URL`, only if the default public Base Sepolia RPC is unreliable.

## Step 3: Redeploy

New variables apply only to a new deployment. In Vercel: **Deployments**, open the menu on the latest production deployment, then **Redeploy**.

## Step 4: Verify

1. Open the live site and log in as **Owner** (the demo wallet works).
2. In the same browser, open `https://proof-pay-psi.vercel.app/api/market/contracts`.
3. Check the JSON:

| Field | Expected |
|---|---|
| `network` | `base-sepolia` |
| `deployed` | `true` |
| `rpcReachable` | `true` |
| `guardianConfigured` | `true` |
| `guardianError` | `null` |
| `guardianOnChain.matches` | `true` |
| `relayer.enabled` | `true` |
| `relayer.funded` | `true` |

4. Then test the flow: create a **new** agent, sign it, buy a service, deliver it as the vendor, release it as the owner. Look for **REAL ON-CHAIN** on the order. Agents signed before the contracts were configured may need to be signed again.

## If something is wrong

| What you see | Likely cause |
|---|---|
| `network` is `unconfigured` | A `NEXT_PUBLIC_` address is missing or misspelled, or no redeploy happened |
| `guardianError` says not configured or malformed | `GUARDIAN_PRIVATE_KEY` missing, or it has quotes or spaces |
| `guardianOnChain.matches` is `false` | The wrong Guardian key was entered |
| `relayer.funded` is `false`, or "insufficient funds" | The relayer wallet needs test ETH from a Base Sepolia faucet (Coinbase Developer Platform has one) |
| `{"error": ...}` about signing in | Log in on the site first, then reload the address |

**Gas warning:** after deployment the relayer wallet held only about `0.000064` test ETH. Top it up from a faucet before a demo.

## Optional: if the site is slow

The server functions were running in Vercel's US East region (`iad1`). If the database is in Singapore, set **Settings, Functions, Region** to Singapore (`sin1`) and redeploy. Check the database region in the Neon dashboard first.

## Do not overclaim

The tokens are simulated and have no real value. The contracts are not audited.
