import { runTurn } from "../src/server/agent.ts";
import { MemoryStore } from "../src/server/memory-store.ts";
import { GREETING } from "../src/server/prompt.ts";

process.loadEnvFile?.(".env");
const store = new MemoryStore();
const call = await store.createCall(GREETING);
console.log("AGENT:", GREETING);
const turns = process.argv.slice(2).length ? process.argv.slice(2) : [
  "I'm an expat, I live in Dubai and I'm salaried.",
  "I earn 35,000 dirhams a month and I pay 3,000 a month for my car.",
  "The apartment is 2.2 million, it's my first home and it's ready.",
  "I'm 34, and 25 years is fine.",
  "Yes please, book a call.",
  "Manvith Rao, 050 000 0199, tomorrow at 11 in the morning.",
];
for (const t of turns) {
  console.log("\nBUYER:", t);
  const r = await runTurn(store, call.id, t);
  for (const e of r.events) console.log("  TOOL", e.name, JSON.stringify(e.args), "->", JSON.stringify(e.result).slice(0, 260));
  console.log(`AGENT (${r.model}, ${r.llm_ms} ms, ${r.tokens} tok):`, r.reply);
}
console.log("\nLEADS:", (await store.listLeads()).filter((l) => !l.synthetic).map((l) => `${l.id} ${l.name} ${l.calculation.result.max_loan}`));
