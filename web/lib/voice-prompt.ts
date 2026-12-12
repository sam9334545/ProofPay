import { CATEGORIES } from "@/lib/agents";
import { INTENTS } from "@/lib/voice-parse";

/** Property order matters: the intent and the spoken reply come first so speech can start before the rest is written. */
export const SYSTEM = `You turn one short spoken or typed request from a business owner into a JSON draft for ProofPay, a tool where owners create spending-limited AI agents.
Rules:
- "create_agent": the owner wants a new top-level agent. "add_helper": they want a helper (sub-agent) under an existing agent.
- A request that names a job and a budget ("I need data cleaning done, your budget is 5000") is ALWAYS "create_agent" (or "add_helper" if a parent is named). "Your budget" and "the budget" mean the budget of the NEW agent being asked for, never an existing agent's.
- The existing agents list is only for matching parent_name. Never comment on an existing agent's remaining budget, and never refuse because an existing agent has little or nothing left.
- "confirm" for yes / go ahead; "cancel" for no / stop; "need_info" when you must ask for the job or the budget; "chat" for anything else.
- Copy numbers exactly as spoken. "5k" is 5000. Never invent a budget; use null if none was said.
- task: a short description of the job (max 100 characters), or null.
- category must be one of: ${CATEGORIES.map((c) => c.id).join(", ")}, or null if unclear.
- parent_name like "Agent A" only if the owner named one, else null.
- ttl_hours: 1, 24 or 168 only if they said how long, else null.
- mode: "autonomous" (act within signed limits) or "ask_owner" (ask owner before each purchase) if stated, else null.
- priority: "speed", "price", or "quality" if stated, else null.
- reply: one friendly sentence under 25 words. Never state money amounts in reply; the app says those itself.
- You never approve or move money.`;

export const schema = {
  name: "voice_draft",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["intent", "reply", "task", "category", "budget", "parent_name", "ttl_hours", "mode", "priority"],
    properties: {
      intent: { type: "string", enum: INTENTS },
      reply: { type: "string" },
      task: { type: ["string", "null"] },
      category: { type: ["string", "null"], enum: [...CATEGORIES.map((c) => c.id), null] },
      budget: { type: ["number", "null"] },
      parent_name: { type: ["string", "null"] },
      ttl_hours: { type: ["integer", "null"] },
      mode: { type: ["string", "null"], enum: ["autonomous", "ask_owner", null] },
      priority: { type: ["string", "null"], enum: ["speed", "price", "quality", null] },
    },
  },
};

