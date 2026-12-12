# Agent API: let your own agent buy through ProofPay

An outside agent program (a script, LangChain, anything that sends HTTP) can act as **one** ProofPay agent, inside the limits its owner signed.

1. In the dashboard, on a signed agent, press **Agent API key**. The key is shown once. A new key replaces the old one.
2. Send it as `Authorization: Bearer pp_agent_...`.

| Call | What it does |
| --- | --- |
| `GET /api/agent/v1/me` | The agent's mission, budget and what it can still spend |
| `GET /api/agent/v1/services?q=words` | Listings that fit its category and free budget, best match first |
| `POST /api/agent/v1/orders` `{ serviceId, amount?, task?, reason? }` | Proposes a purchase. The Guardian checks it against the signed limits |

What the key **cannot** do: lock or release money (the owner does that), act for any other agent, or see a vendor's private floor price. Revoking or pausing the agent cuts its key at once. A purchase outside the limits comes back `BLOCKED` with the reasons, and the proposal is recorded in the order's hash-chained history (`AGENT_DECIDED`).

A working example is in `web/examples/agent-buyer.mjs`:

```bash
PROOFPAY_URL=http://localhost:3000 PROOFPAY_KEY=pp_agent_... node web/examples/agent-buyer.mjs
```

## Agents that decide inside the dashboard

**Let it shop** on a signed agent makes the agent browse the marketplace itself, choose one listing and explain why (an AI model chooses when `OPENAI_API_KEY` is set, plain ranking rules otherwise). The Guardian then checks the proposal like any other.
