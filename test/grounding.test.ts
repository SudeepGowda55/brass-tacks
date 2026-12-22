import { test } from "node:test";
import assert from "node:assert/strict";
import { numbersSaid, ungroundedFields } from "../src/core/grounding.ts";

test("reads the ways people say amounts", () => {
  const n = numbersSaid("I make 35k, the flat is 2.2 million, car loan 3,000 and I'm thirty four");
  for (const v of [35000, 2_200_000, 3000, 34]) assert.ok(n.includes(v), `missing ${v}`);
  assert.ok(!n.includes(35), "35k is not also 35");
  assert.ok(numbersSaid("about one point five").length >= 1);
  assert.ok(numbersSaid("forty two thousand five hundred").includes(42500));
});

test("flags inputs the buyer never said", () => {
  const said = "expat, salary 35,000, car 3,000 a month";
  assert.deepEqual(ungroundedFields({ monthly_income: 35000, monthly_debts: 3000, property_price: 4_500_000 }, said), ["property_price"]);
  assert.deepEqual(ungroundedFields({ term_years: 25 }, "yes that's fine", { term_years: [25] }), []);
});

test("spoken replies stop at the first question", async () => {
  const { oneQuestion } = await import("../src/server/agent.ts");
  assert.equal(oneQuestion("Got it. Is it ready or off-plan?And your age?Please tell me."), "Got it. Is it ready or off-plan?");
  assert.equal(oneQuestion("You could borrow AED 1,760,000."), "You could borrow AED 1,760,000.");
});

test("rules fallback reads a stacked callback answer", async () => {
  const { stateOf } = await import("../src/server/fallback.ts");
  const s = stateOf([
    { role: "assistant", content: null, tool_calls: [{ id: "t1", type: "function", function: { name: "calculate_prequalification", arguments: "{}" } }] },
    { role: "tool", tool_call_id: "t1", name: "calculate_prequalification", content: JSON.stringify({ calc_id: "calc_TEST" }) },
    { role: "assistant", content: "Would you like a free consultant to call you back? If yes, share your name, phone number and a time." },
    { role: "user", content: "Yes, please book a callback." },
    { role: "assistant", content: "And the best phone number to reach you?" },
    { role: "user", content: "Manvith Rao, 050 000 0199, tomorrow at 11 am." },
  ]);
  assert.equal(s.consent, true);
  assert.equal(s.phone, "050 000 0199");
  assert.equal(s.time, "tomorrow at 11 am");
  assert.equal(s.name, "Manvith Rao");
  const answer = (content: string) => stateOf([
    { role: "assistant", content: null, tool_calls: [{ id: "t1", type: "function", function: { name: "calculate_prequalification", arguments: '{"property_price":2200000}' } }] },
    { role: "tool", tool_call_id: "t1", name: "calculate_prequalification", content: JSON.stringify({ calc_id: "calc_TEST" }) },
    { role: "assistant", content: "Would you like a free callback from a mortgage consultant?" },
    { role: "user", content: "Yes" },
    { role: "assistant", content: "And the best phone number to reach you?" },
    { role: "user", content },
  ]);
  for (const p of ["+971501234567", "9876543210", "+91 98765 43210", "050-000-0199", "+971 50 123 4567"]) {
    assert.equal(answer(p).phone, p);
    assert.equal(answer(p).slots.property_price, 2_200_000);
  }
  assert.equal(answer("Actually the price is 1.9 million").slots.property_price, 1_900_000);
});

test("the agent can't claim a booking the server didn't make", async () => {
  const { guardClaims } = await import("../src/server/agent.ts");
  assert.match(guardClaims("Thank you, John. Your callback is scheduled. B T dash 7 K 2 Q.", [], null), /What name should the consultant ask for/);
  assert.equal(guardClaims("Booked. Your reference is B T dash 7 K 2 Q.", [], "BT-HYR5"), "Booked. Your reference is B T dash H Y R 5.");
});

test("a callback needs the name and phone the buyer actually gave", async () => {
  const { ungroundedContact } = await import("../src/core/grounding.ts");
  assert.deepEqual(ungroundedContact("John Doe", "0501234567", "Yes, please book a callback."), ["name", "phone"]);
  assert.deepEqual(ungroundedContact("Manvith Rao", "050 0000 0199", "Manvith Rao, 050-0000-0199, tomorrow at 11"), []);
  const { maskPhones, transcriptOf } = await import("../src/server/transcript.ts");
  for (const said of ["050-000-0388", "050, 000, 0388", "+971 50 000 0388", "0 5 0 0 0 0 0 3 8 8"]) assert.equal(maskPhones(`Sam, ${said}, at 11`, "050 000 0388"), "Sam, •••, at 11");
  assert.equal(maskPhones("AED 1,760,000 at 3.99%, call 2026-12-22 11:00"), "AED 1,760,000 at 3.99%, call 2026-12-22 11:00");
  assert.equal(maskPhones("no, use +971501234567", "050 000 0388"), "no, use •••");
  const call = { id: "t", type: "function" as const, function: { name: "book_callback", arguments: "{}" } };
  assert.deepEqual(transcriptOf([{ role: "assistant", content: "John Doe, 0501234567", tool_calls: [call] }, { role: "assistant", content: "Your name?" }]), [{ role: "assistant", text: "Your name?" }]);
});
