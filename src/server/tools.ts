import { z } from "zod";
import { prequalify, type PrequalInput } from "../core/calculator.ts";
import { numbersSaid, ungroundedContact, ungroundedFields } from "../core/grounding.ts";
import { RULES } from "../core/rules.ts";
import { huspyEligibility, huspyRates, projectsThatFit } from "./huspy.ts";
import type { ToolSpec } from "./llm.ts";
import type { Store, StoredResult } from "./types.ts";

export const prequalSchema = z.object({
  residency: z.enum(["uae_national", "expat_resident", "non_resident"]),
  employment: z.enum(["salaried", "self_employed"]).default("salaried"),
  monthly_income: z.number().positive().max(10_000_000).describe("Gross monthly income in AED"),
  monthly_debts: z.number().min(0).max(10_000_000).describe("Existing monthly debt payments in AED, 0 if none"),
  property_price: z.number().positive().max(1_000_000_000).describe("Property price in AED"),
  is_first_home: z.boolean(),
  is_off_plan: z.boolean(),
  age: z.number().int().min(18).max(90),
  term_years: z.number().int().min(1).max(30).describe("Preferred loan term in years; the maximum allowed is 25"),
});

export const callbackSchema = z.object({
  calc_id: z.string(),
  name: z.string().min(2).max(80),
  phone: z.string().min(7).max(24),
  preferred_time: z.string().min(2).max(60),
  summary: z.string().min(10).max(600).describe("2-3 sentences for the consultant"),
});

const ruleIds = RULES.rules.map((r) => r.id) as [string, ...string[]];
export const explainSchema = z.object({ rule_id: z.enum(ruleIds) });

export const projectsSchema = z.object({
  calc_id: z.string(),
  emirate: z.string().max(40).optional().describe("Emirate or area the buyer prefers, e.g. Dubai, Abu Dhabi, Business Bay"),
});

/** Huspy's live headline rate as a fraction plus a label for the result. */
export async function liveRate() {
  const r = await huspyRates();
  return { rate: r.headline.percent / 100, rateLabel: `Huspy ${r.headline.label}${r.live ? "" : " (last known)"}` };
}

/** Runs the calculator at Huspy's live rate and adds Huspy's own affordability check and the Huspy projects that fit. */
export async function calculateLive(input: PrequalInput): Promise<StoredResult> {
  const pricing = await liveRate();
  const result = prequalify(input, undefined, pricing);
  const [huspy_check, huspy_projects] = await Promise.all([
    huspyEligibility(input, result.term_years),
    result.max_loan > 0 ? projectsThatFit(input, pricing.rate).catch(() => []) : Promise.resolve([]),
  ]);
  return { ...result, huspy_check, huspy_projects };
}

/**
 * JSON schema for the model, with nothing marked required: providers that validate tool calls (Groq does) would
 * otherwise reject a half-filled call outright. The server validates with zod instead and tells the model what is missing.
 */
function spec(name: string, description: string, schema: z.ZodType): ToolSpec {
  const { $schema: _drop, required: _req, ...parameters } = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  return { type: "function", function: { name, description, parameters } };
}

export const TOOL_SPECS: ToolSpec[] = [
  spec("calculate_prequalification",
    "Exact UAE mortgage pre-qualification (Central Bank rules). Call when all answers are known, and again if one changes.",
    prequalSchema),
  spec("book_callback",
    "Book a human consultant callback after a calculation, once the buyer agreed and gave name, phone and time.",
    callbackSchema),
  spec("explain_rule", "Plain-English explanation of one rule from the rules file.", explainSchema),
  spec("find_huspy_projects",
    "Real projects listed on Huspy (live from huspy.com) whose starting price this buyer could finance, checked with the calculator. Use after a calculation when the buyer wants ideas.",
    projectsSchema),
];

/** What the model sees of a tool result: enough to speak from, without the full payload (tokens are scarce). */
export function forModel(ev: ToolEvent): unknown {
  if (ev.name !== "calculate_prequalification" || !ev.ok) return ev.result;
  const r = ev.result as { calc_id: string } & StoredResult;
  const aed = (n: number) => `AED ${n.toLocaleString("en-US")}`;
  return {
    calc_id: r.calc_id,
    verdict: r.verdict,
    max_loan: aed(r.max_loan),
    down_payment: aed(r.down_payment),
    monthly_payment: aed(r.monthly_payment),
    rate: `${r.rate_percent}% (${r.rate_label})`,
    term_years: r.term_years,
    dbr_at_stress_rate: `${r.dbr_percent}%`,
    stress_rate: `${r.stress_rate_percent}%`,
    dbr_limit: `${r.dbr_limit_percent}%`,
    binding_limit: r.binding_limit,
    affordable_price: aed(r.affordable_price),
    notes: r.notes.filter((n) => n.rule_id !== "down_payment_source").map((n) => n.text),
    huspy_calculator_max_loan: r.huspy_check ? aed(r.huspy_check.loan_amount) : "unavailable",
    huspy_projects_that_fit: (r.huspy_projects ?? []).map((p) => `${p.name}, ${p.area}, from ${aed(p.min_price)}`),
  };
}

export interface ToolEvent {
  name: string;
  args: unknown;
  result: unknown;
  ok: boolean;
}

export function phoneDigitsOk(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

export interface CallContext {
  /** Everything the buyer has said on this call. */
  buyerText: string;
  /** Everything the agent has said (only used to accept a term the agent offered, e.g. "25 years"). */
  agentText: string;
}

// Wide on purpose: a buyer who answers the debts question with a plain "No" must not be refused.
const DENIES_DEBTS = /\b(no|not|nope|nah|none|nothing|nil|zero|0|never|without|(?:do|have)n['’]?t|debt[- ]free|paid off)\b/i;

/** Runs one tool call for a call. Every number the agent can say comes out of here. */
export async function runTool(store: Store, callId: string, name: string, rawArgs: string, ctx: CallContext): Promise<ToolEvent> {
  let args: unknown;
  try {
    args = JSON.parse(rawArgs || "{}");
  } catch {
    return { name, args: rawArgs, result: { error: "arguments were not valid JSON" }, ok: false };
  }
  const fail = (error: string) => ({ name, args, result: { error }, ok: false });

  if (name === "calculate_prequalification") {
    const parsed = prequalSchema.safeParse(args);
    if (!parsed.success) {
      const missing = parsed.error.issues.filter((i) => i.code === "invalid_type" && i.message.endsWith("received undefined")).map((i) => i.path.join("."));
      return fail(missing.length
        ? `not calculated: still need ${missing.join(", ")}. Ask the buyer for ${missing.length > 1 ? "them one at a time" : "it"}.`
        : `invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    }
    const { monthly_income, monthly_debts, property_price, age, term_years } = parsed.data;
    const missing = ungroundedFields({ monthly_income, monthly_debts, property_price, age, term_years }, ctx.buyerText, {
      monthly_debts: DENIES_DEBTS.test(ctx.buyerText) ? [0] : [],
      term_years: numbersSaid(ctx.agentText),
    });
    if (missing.length) {
      return fail(`not calculated: the buyer has not said ${missing.join(", ")}. Ask for ${missing.length > 1 ? "them" : "it"} one at a time; never assume a value.`);
    }
    let result: StoredResult;
    try {
      result = await calculateLive(parsed.data);
    } catch (e) {
      return fail((e as Error).message);
    }
    const calc = await store.saveCalculation(callId, parsed.data, result);
    return { name, args: parsed.data, ok: true, result: { calc_id: calc.id, ...result } };
  }

  if (name === "book_callback") {
    const parsed = callbackSchema.safeParse(args);
    if (!parsed.success) return fail(`invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    const calc = await store.getCalculation(parsed.data.calc_id);
    if (!calc || calc.call_id !== callId) return fail("unknown calc_id for this call: run calculate_prequalification first");
    if (!phoneDigitsOk(parsed.data.phone)) return fail("phone number should have 7 to 15 digits");
    const notSaid = ungroundedContact(parsed.data.name, parsed.data.phone, ctx.buyerText);
    if (notSaid.length) return fail(`not booked: the buyer has not said their ${notSaid.join(" or ")} yet. Ask for it; never make one up.`);
    const { lead, created } = await store.createLead({
      call_id: callId, calc_id: calc.id, name: parsed.data.name.trim(), phone: parsed.data.phone.trim(),
      preferred_time: parsed.data.preferred_time.trim(), summary: parsed.data.summary.trim(), synthetic: false,
    });
    return { name, args: parsed.data, ok: true, result: { lead_id: lead.id, already_booked: !created, preferred_time: lead.preferred_time } };
  }

  if (name === "find_huspy_projects") {
    const parsed = projectsSchema.safeParse(args);
    if (!parsed.success) return fail("send the calc_id from calculate_prequalification");
    const calc = await store.getCalculation(parsed.data.calc_id);
    if (!calc || calc.call_id !== callId) return fail("unknown calc_id for this call: run calculate_prequalification first");
    try {
      const { rate } = await liveRate();
      const projects = await projectsThatFit(calc.input, rate, parsed.data.emirate, 3);
      return { name, args: parsed.data, ok: true, result: { source: "huspy.com/ae/projects (live)", projects: projects.map((p) => ({ name: p.name, area: p.area, emirate: p.emirate, developer: p.developer, starting_price: `AED ${p.min_price.toLocaleString("en-US")}`, handover: p.handover, url: p.url })) } };
    } catch {
      return fail("Huspy's project list did not answer; try again shortly");
    }
  }

  if (name === "explain_rule") {
    const parsed = explainSchema.safeParse(args);
    if (!parsed.success) return fail(`unknown rule_id; valid ids: ${ruleIds.join(", ")}`);
    const rule = RULES.rules.find((r) => r.id === parsed.data.rule_id)!;
    return { name, args: parsed.data, ok: true, result: { ...rule, source: RULES.source.title } };
  }

  return fail(`unknown tool ${name}`);
}
