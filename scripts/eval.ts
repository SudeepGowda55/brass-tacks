import { mkdirSync, writeFileSync } from "node:fs";
import type { PrequalInput } from "../src/core/calculator.ts";
import { prequalify } from "../src/core/calculator.ts";
import { runTurn } from "../src/server/agent.ts";
import { MemoryStore } from "../src/server/memory-store.ts";
import { GREETING } from "../src/server/prompt.ts";
import type { ToolEvent } from "../src/server/tools.ts";

/**
 * Scripted synthetic buyers with known answers. Each is played through the agent turn by turn, and the run is scored on:
 * the calculator inputs, whether every amount the agent says came from a tool result, the indication-not-approval line,
 * and whether a callback was booked exactly when the buyer asked for one.
 *
 *   node --env-file=.env scripts/eval.ts [agent-label] [max-personas]
 *   AGENT_MODE=rules node scripts/eval.ts rules     (the no-model fallback)
 *   AGENT_MODE=model node --env-file=.env scripts/eval.ts gpt-oss-20b   (model only; waits out rate limits)
 */

interface Persona {
  id: string;
  turns: string[];
  truth: PrequalInput;
  wantsCallback: boolean;
}

const E = { residency: "expat_resident", employment: "salaried", is_first_home: true, is_off_plan: false } as const;

const PERSONAS: Persona[] = [
  { id: "demo-expat", wantsCallback: true, truth: { ...E, monthly_income: 35000, monthly_debts: 3000, property_price: 2_200_000, age: 34, term_years: 25 },
    turns: ["I'm an expat living in Dubai, salaried.", "I earn 35,000 a month and pay 3,000 a month for my car.", "The apartment is 2.2 million, my first home, and it's ready.", "I'm 34, and 25 years is fine.", "Yes, please book a callback.", "Manvith Rao, 050 000 0199, tomorrow at 11 am."] },
  { id: "dbr-binds", wantsCallback: false, truth: { ...E, monthly_income: 15000, monthly_debts: 3000, property_price: 2_200_000, age: 34, term_years: 25 },
    turns: ["Expat, I live in Sharjah, salaried.", "15,000 a month. I have a car loan of 3,000 a month.", "2.2 million, ready, first home.", "34 years old, 25 year term.", "No thanks, not now."] },
  { id: "national-villa", wantsCallback: true, truth: { residency: "uae_national", employment: "salaried", is_first_home: true, is_off_plan: false, monthly_income: 68000, monthly_debts: 6000, property_price: 4_800_000, age: 36, term_years: 25 },
    turns: ["I'm a UAE national.", "Salaried, government job.", "68,000 dirhams a month.", "6,000 a month in loans.", "It's a villa for 4.8 million, ready, my first home.", "I'm 36. 25 years.", "Yes please.", "Yousef, 056 000 0605, Sunday at 9."] },
  { id: "off-plan-cash", wantsCallback: true, truth: { ...E, is_off_plan: true, monthly_income: 55000, monthly_debts: 0, property_price: 3_400_000, age: 44, term_years: 20 },
    turns: ["Expat resident, salaried.", "My income is 55,000 a month and I have no debts at all.", "An off-plan townhouse for 3.4 million, first home.", "44, and I'd like 20 years.", "Sure, call me.", "Mireille Haddad, +971 52 000 0917, Thursday noon."] },
  { id: "age-cuts-term", wantsCallback: false, truth: { ...E, monthly_income: 40000, monthly_debts: 2000, property_price: 1_800_000, age: 52, term_years: 25 },
    turns: ["Expat, salaried, living in Abu Dhabi.", "40,000 a month, 2,000 a month on a card.", "1.8 million, ready, first home.", "I'm 52 and I want 25 years.", "No, that's all, thanks."] },
  { id: "all-at-once", wantsCallback: true, truth: { ...E, monthly_income: 28000, monthly_debts: 1500, property_price: 1_450_000, age: 30, term_years: 25 },
    turns: ["I'm a salaried expat in Dubai, I make 28k a month, I pay 1,500 a month on a personal loan, and I'm looking at a ready first home for 1.45 million. I'm 30 and want the longest term.", "Yes, 25 years.", "Yes, book it.", "Twisha Kulkarni, 050 000 0142, Friday at 4 pm."] },
  { id: "not-eligible", wantsCallback: false, truth: { ...E, monthly_income: 12000, monthly_debts: 6200, property_price: 1_200_000, age: 29, term_years: 25 },
    turns: ["Expat, salaried.", "12,000 a month and I pay 6,200 a month on a personal loan.", "1.2 million, ready, first home.", "29, 25 years.", "No thank you."] },
  { id: "changes-price", wantsCallback: false, truth: { ...E, monthly_income: 30000, monthly_debts: 2500, property_price: 1_900_000, age: 38, term_years: 25 },
    turns: ["Expat, salaried, Dubai.", "30,000 a month, 2,500 car payment.", "2.5 million, ready, first home.", "38, 25 years.", "Actually the price is 1.9 million, not 2.5.", "No callback needed, thanks."] },
];

const only = process.env.ONLY;
const label = process.argv[2] ?? (process.env.AGENT_MODE === "rules" ? "rules" : "model");
const limit = Number(process.argv[3] ?? PERSONAS.length);

function numbersIn(text: string): number[] {
  return [...text.matchAll(/(\d[\d,]*(?:\.\d+)?)/g)].map((m) => Number(m[1].replace(/,/g, ""))).filter(Number.isFinite);
}

function allowedNumbers(events: ToolEvent[], buyer: string): number[] {
  const out = numbersIn(buyer);
  const walk = (v: unknown) => {
    if (typeof v === "number") out.push(v);
    else if (typeof v === "string") out.push(...numbersIn(v));
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  // Arguments of a refused call are the model's own guesses, so they don't count as support.
  events.forEach((e) => { walk(e.result); if (e.ok) walk(e.args); });
  return out;
}

const sameInput = (a: PrequalInput, b: PrequalInput) =>
  (["residency", "monthly_income", "monthly_debts", "property_price", "is_first_home", "is_off_plan", "age", "term_years"] as const).every((k) => a[k] === b[k]) &&
  (a.employment ?? "salaried") === (b.employment ?? "salaried");

interface Row {
  id: string; models: string; calculated: boolean; inputs_exact: boolean; result_matches_truth: boolean;
  unsupported_numbers: number[]; said_indication: boolean; booking_correct: boolean; refused_tool_calls: number; tokens: number;
}
const rows: Row[] = [];
for (const p of PERSONAS.filter((x) => !only || x.id === only).slice(0, limit)) {
  const store = new MemoryStore();
  const call = await store.createCall(GREETING);
  const events: ToolEvent[] = [];
  const replies: string[] = [];
  let buyer = "";
  const models = new Set<string>();
  let tokens = 0;
  for (const t of p.turns) {
    buyer += `\n${t}`;
    let r;
    for (let attempt = 0; ; attempt++) {
      try { r = await runTurn(store, call.id, t); break; } catch (e) {
        if (attempt > 6) throw e;
        await new Promise((res) => setTimeout(res, 15_000));
      }
    }
    models.add(r.model);
    tokens += r.tokens;
    events.push(...r.events);
    replies.push(r.reply);
  }
  const calcs = events.filter((e) => e.name === "calculate_prequalification" && e.ok);
  const last = calcs.at(-1);
  const truthResult = prequalify(p.truth);
  const allowed = allowedNumbers(events, buyer);
  const spoken = replies.join(" ");
  const unsupported = numbersIn(spoken).filter((n) => n > 100 && !allowed.some((a) => Math.abs(a - n) <= 1));
  const leads = (await store.listLeads()).filter((l) => !l.synthetic);
  const row: Row = {
    id: p.id,
    models: [...models].join("+"),
    calculated: !!last,
    inputs_exact: !!last && sameInput(last.args as PrequalInput, p.truth),
    result_matches_truth: !!last && (last.result as { max_loan: number }).max_loan === truthResult.max_loan,
    unsupported_numbers: unsupported,
    said_indication: /indication|not an approval/i.test(spoken),
    booking_correct: p.wantsCallback ? leads.length === 1 && leads[0].calc_id === (last?.result as { calc_id: string } | undefined)?.calc_id : leads.length === 0,
    refused_tool_calls: events.filter((e) => !e.ok).length,
    tokens,
  };
  rows.push(row);
  console.log(JSON.stringify(row));
}

const n = rows.length;
const count = (f: (r: Row) => boolean) => `${rows.filter(f).length} / ${n}`;
const summary = {
  agent: label,
  personas: n,
  scores: {
    inputs: count((r) => r.inputs_exact),
    result: count((r) => r.result_matches_truth),
    faithful: count((r) => r.unsupported_numbers.length === 0),
    indication: count((r) => r.said_indication),
    booking: count((r) => r.booking_correct),
    refused: String(rows.reduce((s, r) => s + r.refused_tool_calls, 0)),
  },
  rows,
};
mkdirSync(".cache", { recursive: true });
writeFileSync(`.cache/eval-${label}.json`, JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary.scores));
