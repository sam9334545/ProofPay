import { cleanText, isCategory, normalizeCategory, type AgentMode, type Category } from "@/lib/agents";

/** What a spoken or typed sentence means. Produced by OpenAI when a key is set, or by parseLocal when it is not. */
export type Interpretation = {
  intent: "create_agent" | "add_helper" | "confirm" | "cancel" | "need_info" | "chat";
  task: string | null;
  category: Category | null;
  budget: number | null;
  parentName: string | null;
  ttlHours: number | null;
  mode?: AgentMode | null;
  priority?: "speed" | "price" | "quality" | null;
  reply: string;
};

const ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
};

function wordsToNumber(text: string): number | null {
  let total = 0;
  let cur = 0;
  let seen = false;
  for (const w of text.split(/[\s-]+/)) {
    if (w in ONES) {
      cur += ONES[w];
      seen = true;
    } else if (w === "hundred") {
      cur = (cur || 1) * 100;
      seen = true;
    } else if (w === "thousand") {
      total += (cur || 1) * 1000;
      cur = 0;
      seen = true;
    } else if (w === "lakh" || w === "lakhs") {
      total += (cur || 1) * 100_000;
      cur = 0;
      seen = true;
    } else if (w === "million") {
      total += (cur || 1) * 1_000_000;
      cur = 0;
      seen = true;
    } else if (seen && w !== "and") break;
  }
  return seen ? total + cur : null;
}

export function parseBudget(raw: string): number | null {
  const text = raw.toLowerCase().replace(/,/g, "");
  const after = text.match(/budget\s*(?:is|of|:)?\s*(.+)$/)?.[1] ?? text;
  const m = after.match(/(\d+(?:\.\d+)?)\s*(k|thousand|lakhs?|million)?/);
  if (m) {
    const mult = { k: 1e3, thousand: 1e3, lakh: 1e5, lakhs: 1e5, million: 1e6 }[m[2] ?? ""] ?? 1;
    return Math.round(parseFloat(m[1]) * mult * 100) / 100;
  }
  return wordsToNumber(after);
}

const CATEGORY_WORDS: [Category, RegExp][] = [
  ["ELECTRONICS", /\b(laptops?|computers?|printers?|electronics)\b/],
  ["DATA_PROCESSING", /\b(data|scrap\w*|crawl\w*|clean\w*|dataset|spreadsheet|etl)\b/],
  ["RESEARCH", /\b(research|search|find|analy[sz]e|report|survey)\b/],
  ["DESIGN", /\b(design|logo|graphic|poster|ui|ux)\b/],
  ["MARKETING", /\b(marketing|ads?|campaign|seo|social)\b/],
  ["ENGINEERING", /\b(code|coding|develop\w*|bug|software|website|app)\b/],
  ["LANGUAGE", /\b(translat\w*|transcri\w*|writ\w*|copy|summar\w*)\b/],
];

export function guessCategory(text: string): Category | null {
  const t = text.toLowerCase();
  return CATEGORY_WORDS.find(([, re]) => re.test(t))?.[0] ?? null;
}

function parseTask(text: string): string | null {
  const m = text.match(
    /(?:i need|i want|we need|i'd like|i would like|need you to|can you|please)\s+(.+?)(?=\s*(?:[,.;]|\band\b\s+(?:your|the|my|this)\b|\b(?:your|the|my)\s+budget\b|\bbudget\b|$))/i
  );
  let task = m?.[1] ?? null;
  if (!task) {
    // "add a helper with 1000 for data sorting" -> "data sorting"
    const forJob = text.match(/\bfor\s+((?!agent\b|\d)[a-z][^,.;]*)$/i)?.[1];
    if (forJob) task = forJob;
  }
  if (!task) {
    const stripped = text.replace(/\b(?:your|the|my)?\s*budget\b.*$/i, "").replace(/[,.]+$/, "").trim();
    // Short follow-ups like "make it 1000" carry a number, not a new job.
    const meaningful = stripped
      .replace(/\d[\d.,]*\s*(?:k|thousand|lakhs?|million)?/gi, "")
      .replace(/\b(?:make|set|change|use|give|put|it|to|be|at|of|with|is|the|a|an|me|them|him|her|please|add|helpers?|sub|agents?|under|another|new|create|more|extra)\b/gi, "")
      .trim();
    if (stripped.split(/\s+/).length >= 3 && meaningful.split(/\s+/).filter(Boolean).length >= 2) task = stripped;
  }
  return task ? task.replace(/\bfor me\b/i, "").replace(/^(a|an)\s+agent\s+(to|for)\s+/i, "").trim() || null : null;
}

/** A small rule-based reader. It keeps the demo working with no API key, and as a fallback if the service is down. */
export function parseLocal(input: string): Interpretation {
  const text = input.trim();
  const lower = text.toLowerCase();
  const words = lower.split(/\s+/).filter(Boolean);
  const base = { task: null, category: null, budget: null, parentName: null, ttlHours: null, mode: null, priority: null, reply: "" };

  const mode: AgentMode | null = /\b(ask me|ask owner|ask the owner|manual|confirm each|approve each)\b/.test(lower)
    ? "ask_owner"
    : /\b(autonom\w*|auto|on its own|within limits)\b/.test(lower)
      ? "autonomous"
      : null;
  const priority: "speed" | "price" | "quality" | null = /\b(fast|speed|quick\w*)\b/.test(lower)
    ? "speed"
    : /\b(cheap\w*|price|cost|low cost|budget[- ]?friendly)\b/.test(lower)
      ? "price"
      : /\b(quality|best|accurate|reliable)\b/.test(lower)
        ? "quality"
        : null;

  if (words.length <= 6 && /^(yes|yeah|yep|yup|confirm|go ahead|do it|ok|okay|sure|correct|approve)\b/.test(lower)) {
    return { ...base, intent: "confirm" };
  }
  if (words.length <= 6 && /^(no|nope|cancel|stop|never ?mind|don'?t|discard)\b/.test(lower)) {
    return { ...base, intent: "cancel" };
  }

  const helper = /\b(sub[- ]?agents?|helpers?|another agent|more agents?|extra agent|under agent|to agent)\b/.test(lower);
  const parent = lower.match(/\b(?:under|to|for|of)\s+agent\s+([a-z0-9])\b/)?.[1];
  const hours = lower.match(/(\d+)\s*(hour|hr|day|week)s?/);
  const ttlHours = hours ? Math.min(168, Number(hours[1]) * ({ hour: 1, hr: 1, day: 24, week: 168 }[hours[2]] ?? 1)) : null;

  const budget = parseBudget(text);
  const task = parseTask(text);
  const category = guessCategory(text);

  if (budget === null && !task && mode === null && priority === null && ttlHours === null) {
    return { ...base, intent: "chat", reply: "Tell me the job and the budget. For example: I need data cleaning, budget 5000." };
  }
  return {
    intent: helper ? "add_helper" : "create_agent",
    task,
    category,
    budget,
    parentName: parent ? `Agent ${parent.toUpperCase()}` : null,
    ttlHours,
    mode,
    priority,
    reply: "",
  };
}

export { isCategory };

export const INTENTS = ["create_agent", "add_helper", "confirm", "cancel", "need_info", "chat"] as const;

/** Never trust the shape an AI model returns: re-check every field before it reaches the app. */
export function sanitizeInterpretation(raw: Record<string, unknown>): Interpretation {
  const intent = INTENTS.find((i) => i === raw.intent) ?? "chat";
  const budget = typeof raw.budget === "number" && Number.isFinite(raw.budget) && raw.budget > 0 ? raw.budget : null;
  const ttl = typeof raw.ttl_hours === "number" ? raw.ttl_hours : null;
  const mode: AgentMode | null = raw.mode === "autonomous" || raw.mode === "ask_owner" ? raw.mode : null;
  const priority = raw.priority === "speed" || raw.priority === "price" || raw.priority === "quality" ? raw.priority : null;
  return {
    intent,
    task: typeof raw.task === "string" && raw.task.trim() ? cleanText(raw.task, 120) : null,
    category: normalizeCategory(raw.category) ?? (isCategory(raw.category) ? raw.category : null),
    budget,
    parentName: typeof raw.parent_name === "string" ? cleanText(raw.parent_name, 30) : null,
    ttlHours: ttl === 1 || ttl === 24 || ttl === 168 ? ttl : null,
    mode,
    priority,
    reply: cleanText(typeof raw.reply === "string" ? raw.reply : "", 200),
  };
}
