import type { PrequalInput } from "../core/calculator.ts";
import { numbersSaid } from "../core/grounding.ts";
import type { Residency } from "../core/rules.ts";
import { runTool, type CallContext, type ToolEvent } from "./tools.ts";
import type { ChatMessage, Store, StoredResult } from "./types.ts";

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

const PHONE = /\+?\d(?:[\s().-]*\d){8,14}/;

/**
 * Reads amounts clause by clause, so "40,000 a month, 2,000 a month on a card" fills income and debts,
 * and "I'm 52 and I want 25 years" fills age and term. Phone numbers and "not 2.5" corrections are ignored.
 */
export function readNumbers(u: string, asked: string[], slots: Partial<PrequalInput>) {
  const text = u.replace(new RegExp(PHONE.source, "g"), " ").replace(/\bnot\s+[\d.,]+\s*(million|k|thousand)?/gi, " ");
  if (/\bno (debts?|loans?|credit cards?)\b|\bdebt[- ]free\b|\bnothing\b|\bnone\b|\bzero\b/i.test(text)) slots.monthly_debts = 0;
  const clauses = text.split(/,(?!\d{3})|;|\.(?!\d)|\band\b|\bbut\b/i).map((c) => c.trim()).filter(Boolean);
  const order = asked.filter((a) => ["monthly_income", "monthly_debts", "property_price", "age", "term_years"].includes(a));
  for (const c of clauses) {
    const nums = numbersSaid(c);
    if (!nums.length) continue;
    const v = Math.max(...nums);
    const isTerm = /\byears?\b/i.test(c) && !/\bold\b/i.test(c);
    if (/million|\bprice\b|apartment|villa|flat|townhouse|property|\bcosts?\b/i.test(c) || v >= 150_000) slots.property_price = v;
    else if (/\b(car|loans?|debts?|cards?|pay(ing|ments?)?|instal+ments?|emi)\b/i.test(c) && v >= 100) slots.monthly_debts = v;
    else if (/\b(earn|income|salary|make|paid)\b/i.test(c) && v >= 1000) slots.monthly_income = v;
    else if (/\b(old|age)\b|\bi'?m\s+\d|\bi am\s+\d/i.test(c) && v >= 18 && v <= 90 && Number.isInteger(v)) slots.age = v;
    else if (isTerm && v >= 1 && v <= 30 && Number.isInteger(v)) slots.term_years = v;
    else {
      // A bare number answers the question that was asked, in order.
      const slot = order.shift();
      if (slot === "monthly_income" && v >= 1000) slots.monthly_income = v;
      else if (slot === "monthly_debts") slots.monthly_debts = v;
      else if (slot === "property_price" && v >= 100_000) slots.property_price = v;
      else if (slot === "age" && v >= 18 && v <= 90 && Number.isInteger(v)) slots.age = v;
      else if (slot === "term_years" && v >= 1 && v <= 30 && Number.isInteger(v)) slots.term_years = v;
      else if (v >= 1000 && v < 150_000 && slots.monthly_income === undefined) slots.monthly_income = v;
      else if (v >= 18 && v <= 90 && Number.isInteger(v) && slots.age === undefined) slots.age = v;
    }
  }
  if (asked.includes("term_years") && slots.term_years === undefined && /\b(longest|maximum|max|fine|yes|sure)\b/i.test(text)) slots.term_years = 25;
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
    // A question from the buyer ("what could I buy off-plan?") is not an answer.
    if (/\?\s*$/.test(u) || /^\s*(what|how|can|could|which|where|why|is it|do you)\b/i.test(u)) {
      if (s.calcId && s.callbackOffered && s.consent === undefined && YES.test(u)) s.consent = true;
      continue;
    }

    const res = residencyFrom(u);
    if (res) s.slots.residency = res;
    if (/self[- ]employed|own (a|my) business|business owner/i.test(u)) s.slots.employment = "self_employed";
    else if (/\b(salaried|employed|salary|work for|job)\b/i.test(u)) s.slots.employment ??= "salaried";
    if (/\b(off[- ]plan|under construction|handover)\b/i.test(u)) s.slots.is_off_plan = true;
    else if (/\b(ready|completed|move[- ]in|secondary)\b/i.test(u)) s.slots.is_off_plan = false;
    if (/\b(second|third|investment|another) (home|property|apartment)\b|already own/i.test(u)) s.slots.is_first_home = false;
    else if (/\bfirst (home|property|apartment|place)\b/i.test(u)) s.slots.is_first_home = true;

    // An answer to "what name / phone number?" is not an amount, unless the buyer says it is a correction.
    const contactOnly = asked.length > 0 && asked.every((a) => a === "name" || a === "phone");
    if (!contactOnly || /million|\d\s*k\b|price|income|salary|earn|debt|loan|years/i.test(u)) readNumbers(u, asked, s.slots);
    if (asked.length === 1 && asked[0] === "is_first_home" && s.slots.is_first_home === undefined) s.slots.is_first_home = YES.test(u) && !NO.test(u);
    if (s.calcId && (asked.includes("callback") || (s.callbackOffered && s.consent === undefined))) {
      if (YES.test(u)) s.consent = true;
      else if (NO.test(u)) s.consent = false;
      else if (PHONE.test(u)) s.consent = true;
    }
    if (s.consent) {
      const phone = u.match(PHONE);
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

export function resultSentence(r: StoredResult, askedTerm?: number): string {
  const term = askedTerm && Number(r.term_years) < askedTerm && Number(r.term_years) > 0
    ? `Because of the age limit, the longest term is ${r.term_years} years. `
    : "";
  const tooOld = r.term_years === 0 ? r.notes.find((n) => n.rule_id === "tenor") : undefined;
  const head = tooOld ? `Right now no mortgage fits. ${tooOld.text}`
    : r.verdict === "not_eligible"
    ? `Right now no mortgage fits: existing debts already take ${r.dbr_percent}% of income, and the limit is ${r.dbr_limit_percent}%.`
    : `You could borrow up to ${aed(Number(r.max_loan))}, with a down payment of ${aed(Number(r.down_payment))} and a monthly payment of about ${aed(Number(r.monthly_payment))} at ${r.rate_percent}%, ${String(r.rate_label).replace(/^Huspy /, "Huspy's ")} rate. ` +
      `At the stress-test rate your debt burden would be ${r.dbr_percent}%, against the ${r.dbr_limit_percent}% limit.`;
  const bind = r.verdict === "needs_larger_down_payment"
    ? ` The ${r.binding_limit === "dbr" ? "debt burden" : "income"} limit binds, so a price up to about ${aed(Number(r.affordable_price))} fits.`
    : "";
  return `${term}${head}${bind} This is an indication, not an approval. Would you like a free callback from a mortgage consultant?`;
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
    return say(resultSentence(ev.result as StoredResult, input.term_years));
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

