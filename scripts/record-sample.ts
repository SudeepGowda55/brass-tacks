import { writeFileSync } from "node:fs";
import { runTurn } from "../src/server/agent.ts";
import { MemoryStore } from "../src/server/memory-store.ts";
import { GREETING } from "../src/server/prompt.ts";

/** Runs one real call through the agent and saves it for the home page's "Inside one call" panel. */
const store = new MemoryStore(false);
const call = await store.createCall(GREETING);
const turns = [
  "Hi, I'm an expat living in Dubai Marina, salaried.",
  "My salary is 35,000 a month and I pay 3,000 a month for my car.",
  "The apartment is 2.2 million. It's my first home and it's ready.",
  "I'm 34. 25 years is fine.",
  "Yes, please book a callback.",
  "Manvith Rao, 050 000 0199, tomorrow at 11 am.",
];
const steps: Array<Record<string, string>> = [{ kind: "assistant", text: GREETING }];
const models = new Set<string>();
for (const t of turns) {
  steps.push({ kind: "user", text: t });
  const r = await runTurn(store, call.id, t);
  models.add(r.model);
  for (const e of r.events) {
    const res = e.result as Record<string, unknown>;
    const brief = e.name === "calculate_prequalification" && e.ok
      ? { calc_id: res.calc_id, verdict: res.verdict, max_loan: res.max_loan, down_payment: res.down_payment, monthly_payment: res.monthly_payment, dbr_percent: res.dbr_percent }
      : res;
    steps.push({ kind: "tool", name: e.name, args: JSON.stringify(e.args), result: JSON.stringify(brief) });
  }
  steps.push({ kind: "assistant", text: r.reply });
  console.log(`[${r.model}]`, t, "\n  ->", r.reply);
}
const date = new Date().toISOString().slice(0, 10);
writeFileSync("src/data/sample-call.json", JSON.stringify({ label: `Recorded ${date}, typed turns`, model: [...models].join(", "), steps }, null, 1));
