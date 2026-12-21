import { readFileSync, writeFileSync } from "node:fs";

/** Turns .cache/eval-<agent>.json runs into src/data/eval.json for the rules page. */
const agents = process.argv.slice(2);
const runs = agents.map((a) => {
  const r = JSON.parse(readFileSync(`.cache/eval-${a}.json`, "utf8"));
  const of = r.personas < 8 ? ` (${r.personas} of 8 run)` : "";
  return { agent: a === "rules" ? "Rules fallback (no model)" : `Agent (Groq models, Kimi K3.1 fallback)${of}`, scores: r.scores };
});
const date = new Date().toISOString().slice(0, 10);
writeFileSync("src/data/eval.json", JSON.stringify({
  description: `Eight scripted test buyers with known answers (a within-limits expat, a buyer the debt burden limit stops, a UAE national near the AED 5M line, an off-plan cash buyer, a buyer whose age cuts the term, one who gives everything in one sentence, one whose debts rule out any mortgage, and one who changes the price mid-call). Each call is played turn by turn and checked against the planted truth. Run on ${date}.`,
  caveat: "Typed turns, not audio, so speech-to-text errors are not measured. Eight personas is a smoke test, not a benchmark. \"Refused tool calls\" counts calls the server rejected (a number the buyer never said, or a field still missing); each one was followed by the agent asking the buyer instead. The agent missed one buyer (debts above the limit): while it hopped between rate-limited models it closed the call without calculating; replayed alone, the same buyer passes. Calculations run at Huspy's live rate.",
  checks: [
    { id: "inputs", label: "Calculator called with exactly the buyer's answers" },
    { id: "result", label: "Final result matches the planted truth" },
    { id: "faithful", label: "Every amount spoken came from a tool result or the buyer" },
    { id: "indication", label: "Said it is an indication, not an approval" },
    { id: "booking", label: "Callback booked exactly when asked for, from the stored calculation" },
    { id: "refused", label: "Tool calls refused by the server (total)" },
  ],
  runs,
}, null, 1));
console.log(runs);
