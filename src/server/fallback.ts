import type { PrequalInput } from "../core/calculator.ts";
import { numbersSaid } from "../core/grounding.ts";
import type { Residency } from "../core/rules.ts";
import { runTool, type CallContext, type ToolEvent } from "./tools.ts";
import type { ChatMessage, Store } from "./types.ts";

/**
 * Rules-only fallback for when every language model is rate limited. It runs the same conversation with fixed
 * questions and keyword parsing, and calls the same tools, so a call that started on the model can finish here.
 */

type Slot = keyof PrequalInput;
const ORDER: Slot[] = ["residency", "employment", "monthly_income", "monthly_debts", "property_price", "is_first_home", "is_off_plan", "age", "term_years"];

export const QUESTIONS: Record<Slot | "name" | "phone" | "time", string> = {
  residency: "Are you a UAE national, an expat living in the UAE, or a non-resident?",
  employment: "Are you salaried, or self-employed?",
  monthly_income: "What is your gross monthly income in dirhams?",
  monthly_debts: "How much do you pay each month on existing loans or credit cards? Zero is fine.",
  property_price: "What is the price of the property?",
  is_first_home: "Is this your first home in the UAE?",
  is_off_plan: "Is the property ready, or off-plan?",
  age: "How old are you?",
  term_years: "How many years would you like the loan for? Twenty-five is the maximum.",
  name: "Great. What name should the consultant ask for?",
  phone: "And the best phone number to reach you?",
  time: "When is a good time for the call?",
};

/** Which questions an agent message asks, from keywords (works on the model's wording too). */
export function slotsAsked(text: string): Array<Slot | "name" | "phone" | "time" | "callback"> {
  const t = text.toLowerCase();
  const asked: Array<Slot | "name" | "phone" | "time" | "callback"> = [];
  if (/national|expat|non-resident|residen/.test(t)) asked.push("residency");
  if (/salaried|self-employed|employ/.test(t)) asked.push("employment");
  if (/income|salary|earn/.test(t)) asked.push("monthly_income");
  if (/debt|loans? (or|payments)|credit card|pay each month/.test(t)) asked.push("monthly_debts");
  if (/price|cost of the property|property cost/.test(t)) asked.push("property_price");
  if (/first home|second home/.test(t)) asked.push("is_first_home");
  if (/off-plan|off plan|ready/.test(t) && !/when you.re ready/.test(t)) asked.push("is_off_plan");
  if (/\bage\b|how old/.test(t)) asked.push("age");
  if (/term|how many years|years would you like/.test(t)) asked.push("term_years");
  if (/callback|consultant (to )?call|book a call|call you back/.test(t)) asked.push("callback");
  if (/\bname\b/.test(t)) asked.push("name");
  if (/phone|number to reach/.test(t)) asked.push("phone");
  if (/good time|what time|when is a good|when should/.test(t)) asked.push("time");
  return asked;
}

const YES = /\b(yes|yeah|yep|sure|please|ok(ay)?|go ahead|book|correct|it is|definitely)\b/i;
const NO = /\b(no|nope|not really|don't|do not|never mind)\b/i;

export interface FallbackState {
  slots: Partial<PrequalInput>;
  calcId?: string;
  calcArgs?: PrequalInput;
  callbackOffered: boolean;
  consent?: boolean;
  name?: string;
  phone?: string;
  time?: string;
  leadId?: string;
}

function residencyFrom(t: string): Residency | undefined {
  if (/non[- ]?resident|live (abroad|outside)|don't live in the uae/i.test(t)) return "non_resident";
  if (/\b(uae national|emirati|national)\b/i.test(t)) return "uae_national";
  if (/\b(expat|resident|live in (dubai|abu dhabi|sharjah|the uae|uae|ajman))\b/i.test(t)) return "expat_resident";
  return undefined;
}

/** Replays the call and works out what is known so far. */
export function stateOf(messages: ChatMessage[]): FallbackState {
  const s: FallbackState = { slots: {}, callbackOffered: false };
  let lastAgent = "";
  const toolArgs = new Map<string, string>();

  for (const m of messages) {
    if (m.role === "assistant") {
      if (typeof m.content === "string" && m.content) lastAgent = m.content;
      for (const tc of m.tool_calls ?? []) toolArgs.set(tc.id, tc.function.arguments);
      if (lastAgent && slotsAsked(lastAgent).includes("callback")) s.callbackOffered = true;
      continue;
    }
    if (m.role === "tool") {
      try {
        const res = JSON.parse(m.content);
        if (m.name === "calculate_prequalification" && res.calc_id) {
          s.calcId = res.calc_id;
          s.calcArgs = JSON.parse(toolArgs.get(m.tool_call_id) ?? "{}");
          s.slots = { ...s.slots, ...s.calcArgs };
        }
        if (m.name === "book_callback" && res.lead_id) s.leadId = res.lead_id;
      } catch { /* ignore malformed tool output */ }
      continue;
    }
    if (m.role !== "user") continue;
    const u = m.content;
    const asked = slotsAsked(lastAgent);

    const res = residencyFrom(u);
    if (res) s.slots.residency = res;
    if (/self[- ]employed|own (a|my) business|business owner/i.test(u)) s.slots.employment = "self_employed";
    else if (/\b(salaried|employed|salary|work for|job)\b/i.test(u)) s.slots.employment ??= "salaried";
    if (/\b(off[- ]plan|under construction|handover)\b/i.test(u)) s.slots.is_off_plan = true;
    else if (/\b(ready|completed|move[- ]in|secondary)\b/i.test(u)) s.slots.is_off_plan = false;
    if (/\b(second|third|investment|another) (home|property|apartment)\b|already own/i.test(u)) s.slots.is_first_home = false;
    else if (/\bfirst (home|property|apartment|place)\b/i.test(u)) s.slots.is_first_home = true;

    const nums = numbersSaid(u);
    const big = nums.filter((n) => n >= 100_000);
    const money = nums.filter((n) => n >= 500 && n < 100_000);
    const small = nums.filter((n) => n >= 1 && n <= 90);
    if (/\b(earn|income|salary|make)\b/i.test(u) && money.length) s.slots.monthly_income = Math.max(...money.slice(0, 1));
    if (/\b(car|loan|debt|card|pay(ing)?)\b/i.test(u) && money.length) {
      const debt = money.find((n) => n !== s.slots.monthly_income);
      if (debt !== undefined) s.slots.monthly_debts = debt;
    }
    if (/\b(no|zero|none|nothing)\b.*\b(debt|loan|card)s?\b|\bno debts?\b|\bnone\b|\bzero\b/i.test(u) && asked.includes("monthly_debts")) s.slots.monthly_debts = 0;
    if (big.length) s.slots.property_price = Math.max(...big);
    const ageMatch = u.match(/\b(?:i'?m|i am|age(?:d)?)\s*(\d{2})\b|\b(\d{2})\s*years? old\b/i);
    if (ageMatch) s.slots.age = Number(ageMatch[1] ?? ageMatch[2]);
    const termMatch = u.match(/\b(\d{1,2})\s*(?:-|\s)?years?\b(?!\s*old)/i);
    if (termMatch && (asked.includes("term_years") || /\b(term|loan|mortgage|fine|over)\b/i.test(u))) s.slots.term_years = Number(termMatch[1]);

    // A bare answer to a single question.
    if (asked.length === 1) {
      const q = asked[0];
      if (q === "monthly_income" && money.length) s.slots.monthly_income = money[0];
      if (q === "monthly_debts" && money.length) s.slots.monthly_debts = money[0];
      if (q === "property_price" && big.length) s.slots.property_price = Math.max(...big);
      if (q === "age" && small.length) s.slots.age = small[0];
      if (q === "term_years" && small.length) s.slots.term_years = small[0];
      if (q === "term_years" && YES.test(u) && !small.length) s.slots.term_years = 25;
      if (q === "is_first_home" && s.slots.is_first_home === undefined) s.slots.is_first_home = YES.test(u) && !NO.test(u);
      if (q === "employment" && !s.slots.employment && YES.test(u)) s.slots.employment = "salaried";
    }
    if (asked.includes("callback") || (s.callbackOffered && s.consent === undefined)) {
      if (YES.test(u)) s.consent = true;
      else if (NO.test(u)) s.consent = false;
    }
    if (s.consent) {
      const phone = u.match(/\+?\d[\d\s-]{6,18}\d/);
      if (phone) s.phone = phone[0].trim();
      const named = u.match(/\b(?:my name is|i am|i'm|this is|it's|name'?s)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
      if (named) s.name = named[1];
      else if (asked.includes("name")) {
        const lead = u.trim().split(/[,\d]/)[0].trim().replace(/[.!]$/, "");
        if (/^[A-Za-z][A-Za-z .'-]{1,40}$/.test(lead) && lead.split(/\s+/).length <= 4 && !YES.test(lead) && !NO.test(lead)) s.name = lead;
      }
      if (!s.name && phone) {
        const lead = u.trim().split(/[,\d]/)[0].trim();
        if (/^([A-Z][a-z'-]+)(\s[A-Z][a-z'-]+){0,3}$/.test(lead) && !YES.test(lead)) s.name = lead;
      }
      const when = u.match(/\b(today|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|morning|afternoon|evening)\b[^,.]*|\b\d{1,2}(:\d{2})?\s*(am|pm)\b/i);
      if (when) s.time = when[0].trim();
      else if (asked.includes("time") && u.trim().length > 1) s.time = u.trim();
    }
  }
  return s;
}

const aed = (n: number) => `AED ${n.toLocaleString("en-US")}`;

function summaryOf(input: PrequalInput, r: Record<string, unknown>): string {
  const who = { uae_national: "UAE national", expat_resident: "Expat resident", non_resident: "Non-resident" }[input.residency];
  return `${who}, ${input.employment === "self_employed" ? "self-employed" : "salaried"}, income ${aed(input.monthly_income)} a month, debts ${aed(input.monthly_debts)}. ` +
    `${input.is_off_plan ? "Off-plan" : "Ready"} ${input.is_first_home ? "first home" : "second home"} at ${aed(input.property_price)}. ` +
    `Verdict ${String(r.verdict).replace(/_/g, " ")}, max loan ${aed(Number(r.max_loan))}. (Captured by the rules fallback.)`;
}

export function resultSentence(r: Record<string, number | string>): string {
  const head = r.verdict === "not_eligible"
    ? `Right now no mortgage fits: existing debts already take ${r.dbr_percent}% of income, and the limit is ${r.dbr_limit_percent}%.`
    : `You could borrow up to ${aed(Number(r.max_loan))}, with a down payment of ${aed(Number(r.down_payment))} and a monthly payment of about ${aed(Number(r.monthly_payment))} at an illustrative ${r.rate_percent}%. ` +
      `At the stress-test rate your debt burden would be ${r.dbr_percent}%, against the ${r.dbr_limit_percent}% limit.`;
  const bind = r.verdict === "needs_larger_down_payment"
    ? ` The ${r.binding_limit === "dbr" ? "debt burden" : "income"} limit binds, so a price up to about ${aed(Number(r.affordable_price))} fits.`
    : "";
  return `${head}${bind} This is an indication, not an approval. Would you like a free callback from a mortgage consultant?`;
}

/** One fallback turn. Pure state machine plus the shared tools. */
export async function fallbackTurn(store: Store, callId: string, history: ChatMessage[], ctx: CallContext): Promise<{ reply: string; events: ToolEvent[]; added: ChatMessage[] }> {
  const s = stateOf(history);
  const events: ToolEvent[] = [];
  const added: ChatMessage[] = [];
  const say = (reply: string) => ({ reply, events, added });

  const tool = async (name: string, args: unknown) => {
    const id = `fb_${Date.now().toString(36)}_${events.length}`;
    const ev = await runTool(store, callId, name, JSON.stringify(args), ctx);
    events.push(ev);
    added.push({ role: "assistant", content: null, tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
    added.push({ role: "tool", tool_call_id: id, name, content: JSON.stringify(ev.result) });
    return ev;
  };

  if (s.leadId) return say(`You're booked. Your reference is ${s.leadId}. A consultant will call you then. Anything else I can help with?`);

  const missing = ORDER.find((k) => s.slots[k] === undefined);
  if (missing) return say(QUESTIONS[missing]);

  const input = s.slots as PrequalInput;
  const changed = !s.calcArgs || ORDER.some((k) => s.calcArgs![k] !== input[k]);
  if (changed) {
    const ev = await tool("calculate_prequalification", input);
    if (!ev.ok) return say(`Sorry, I need to check one thing. ${String((ev.result as { error: string }).error).split(":")[0]}. ${QUESTIONS.monthly_income}`);
    return say(resultSentence(ev.result as Record<string, number | string>));
  }

  if (s.consent === undefined) return say("Would you like a free callback from a mortgage consultant?");
  if (s.consent === false) return say("No problem. You can call back any time. Thank you for calling.");
  if (!s.name) return say(QUESTIONS.name);
  if (!s.phone) return say(QUESTIONS.phone);
  if (!s.time) return say(QUESTIONS.time);

  const calc = await store.getCalculation(s.calcId!);
  const ev = await tool("book_callback", {
    calc_id: s.calcId, name: s.name, phone: s.phone, preferred_time: s.time,
    summary: summaryOf(input, (calc?.result ?? {}) as unknown as Record<string, unknown>),
  });
  if (!ev.ok) return say(`Sorry, that didn't go through: ${(ev.result as { error: string }).error}. ${QUESTIONS.phone}`);
  const ref = (ev.result as { lead_id: string }).lead_id;
  return say(`Done. A consultant will call ${s.name} ${s.time}. Your reference is ${ref}. Thank you for calling.`);
}

