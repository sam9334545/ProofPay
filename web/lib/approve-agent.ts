import type { Agent } from "@/lib/agents";
import type { AnyTypedData } from "@/lib/capsule";
import { api } from "@/lib/market-client";
import { signerFor } from "@/lib/wallet-client";

type Req = { typedData: AnyTypedData; registration?: { typedData: AnyTypedData } };

/**
 * Records the owner's "yes, spend up to this much". It is the same signature as the detailed signing window, made
 * when the owner presses the button that states the amount. A MetaMask owner still sees their wallet ask.
 */
export async function approveAgent(agent: Agent, address: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const req = await api<Req>(`/api/market/agents/${agent.id}/sign`);
  if (!req.ok) return { ok: false, error: req.error };
  const signer = await signerFor(address);
  if (!signer) return { ok: false, error: "Please log in again on this computer." };
  try {
    const registrationSignature = req.data.registration ? await signer.signTypedData(req.data.registration.typedData) : undefined;
    const signature = await signer.signTypedData(req.data.typedData);
    const r = await api<Agent>(`/api/market/agents/${agent.id}/sign`, { body: { signature, ...(registrationSignature ? { registrationSignature } : {}) } });
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  } catch {
    return { ok: false, error: "The approval was cancelled. Nothing can be spent." };
  }
}
