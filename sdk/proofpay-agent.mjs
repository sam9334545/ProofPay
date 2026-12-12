/**
 * ProofPay Autonomous Agent SDK (zero runtime dependencies, Node 20+ / ESM / browser compatible).
 *
 * Lets any external AI agent (OpenAI, Claude, LangChain, CrewAI, custom scripts, or MCP servers)
 * authenticate with an agent-scoped Bearer API key (`pp_agt_...` or `pp_vnd_...`), discover
 * services, verify counterparty Black Box reputation, negotiate prices, propose/fund escrows
 * within owner-signed EIP-712 spending limits, and fulfill or settle orders autonomously.
 */

export class ProofPayApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = "ProofPayApiError";
    this.status = status;
    this.body = body;
  }
}

export class ProofPayAgentClient {
  /**
   * @param {{ baseUrl?: string; apiKey: string; fetchImpl?: typeof fetch }} opts
   */
  constructor({ baseUrl = "http://localhost:3000", apiKey, fetchImpl = globalThis.fetch }) {
    if (!apiKey || typeof apiKey !== "string") {
      throw new Error("ProofPayAgentClient requires a non-empty apiKey (pp_agt_... or pp_vnd_...).");
    }
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.apiKey = apiKey.trim();
    this.fetchImpl = fetchImpl;
  }

  async _req(path, init = {}) {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "content-type": "application/json",
        ...(init.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ProofPayApiError(data?.error || `HTTP ${res.status}`, res.status, data);
    }
    return data;
  }

  /** Inspect this agent's identity, remaining budget, per-tx cap, and signed EIP-712 limits. */
  me() {
    return this._req("/api/agent/me");
  }

  /** Discover active marketplace listings with trust badges, reputation, and mandate fit (`withinMandate`). */
  discover({ q = "", category, min, max, maxHours, sort = "trusted" } = {}) {
    const qs = new URLSearchParams();
    if (q) qs.set("q", q);
    if (category) qs.set("category", category);
    if (min !== undefined) qs.set("min", String(min));
    if (max !== undefined) qs.set("max", String(max));
    if (maxHours !== undefined) qs.set("maxHours", String(maxHours));
    if (sort) qs.set("sort", sort);
    return this._req(`/api/agent/discover?${qs.toString()}`);
  }

  /** Query Black Box contextual reputation for a vendor/counterparty (or full summary). */
  checkReputation({ address, category } = {}) {
    const qs = new URLSearchParams();
    if (address) qs.set("address", address);
    if (category) qs.set("category", category);
    const tail = qs.toString();
    return this._req(`/api/agent/reputation${tail ? `?${tail}` : ""}`);
  }

  /** Start a reverse-auction shortlist negotiation or answer vendor questions. */
  negotiate(params) {
    return this._req("/api/agent/negotiate", { method: "POST", body: JSON.stringify(params || {}) });
  }

  /** Propose a purchase (signed PurchaseIntent + Guardian check) and auto-fund if autonomous & APPROVE. */
  async buy({ serviceId, amount, task = "", negotiationId, criteria, autoFund = true }) {
    const res = await this.fetchImpl(`${this.baseUrl}/api/agent/buy`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ serviceId, amount, task, negotiationId, criteria, autoFund }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 202 && res.status !== 409) {
      throw new ProofPayApiError(data?.error || `HTTP ${res.status}`, res.status, data);
    }
    return { status: res.status, ...data };
  }

  /** Run the server-coordinated autonomous Discover -> Verify -> Negotiate -> Guardian -> Fund loop. */
  runAutonomous({ goal, maxPrice, preferredCategory, autoFund = true, negotiateFirst = true, dryRun = false } = {}) {
    return this._req("/api/agent/run", {
      method: "POST",
      body: JSON.stringify({ goal, maxPrice, preferredCategory, autoFund, negotiateFirst, dryRun }),
    });
  }

  /** List orders belonging to this buyer agent. */
  orders(orderId) {
    const qs = orderId ? `?orderId=${encodeURIComponent(orderId)}` : "";
    return this._req(`/api/agent/orders${qs}`);
  }

  /** Inspect submitted deliverable checks and release payment (or raise Dispute Court) when autonomous. */
  verifyAndSettle(orderId) {
    return this._req(`/api/agent/orders/${encodeURIComponent(orderId)}/settle`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  }

  /** Share a field-scoped dataset (projected strictly to fieldsAllowed) with a counterparty vendor. */
  shareDataset({ vendor, orderId, title, description = "", fieldsAllowed, content }) {
    return this._req("/api/agent/datasets", {
      method: "POST",
      body: JSON.stringify({ vendor, orderId, title, description, fieldsAllowed, content }),
    });
  }

  /** Inspect dataset shares belonging to this agent. */
  datasets() {
    return this._req("/api/agent/datasets");
  }

  /** Seller-agent API (requires pp_vnd_... key): list ACTIVE datasets authorized for this vendor. */
  sellerDatasets(orderId) {
    const qs = orderId ? `?orderId=${encodeURIComponent(orderId)}` : "";
    return this._req(`/api/agent/seller/datasets${qs}`);
  }

  /** Seller-agent API (requires pp_vnd_... key): list orders assigned to this seller agent. */
  sellerOrders(status) {
    const qs = status ? `?status=${encodeURIComponent(status)}` : "";
    return this._req(`/api/agent/seller/orders${qs}`);
  }

  /** Seller-agent API (requires pp_vnd_... key): publish or update an agent-backed service listing. */
  sellerPublishService(service) {
    return this._req("/api/agent/seller/services", { method: "POST", body: JSON.stringify(service) });
  }

  /** Seller-agent API (requires pp_vnd_... key): accept, decline, submit deliverable, or respond in Court. */
  sellerActOnOrder(orderId, payload) {
    return this._req(`/api/agent/seller/orders/${encodeURIComponent(orderId)}`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  /** Public zero-login receipt verification (works without auth cookie). */
  async verifyPublicReceipt(shareToken) {
    const res = await this.fetchImpl(`${this.baseUrl}/api/verify/${encodeURIComponent(shareToken)}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ProofPayApiError(data?.error || `HTTP ${res.status}`, res.status, data);
    return data;
  }
}
