import { test } from "node:test";
import assert from "node:assert/strict";
import { numbersSaid, ungroundedFields } from "../src/core/grounding.ts";

test("reads the ways people say amounts", () => {
  const n = numbersSaid("I make 35k, the flat is 2.2 million, car loan 3,000 and I'm thirty four");
  for (const v of [35000, 2_200_000, 3000, 34]) assert.ok(n.includes(v), `missing ${v}`);
  assert.ok(numbersSaid("about one point five").length >= 1);
  assert.ok(numbersSaid("forty two thousand five hundred").includes(42500));
});

test("flags inputs the buyer never said", () => {
  const said = "expat, salary 35,000, car 3,000 a month";
  assert.deepEqual(ungroundedFields({ monthly_income: 35000, monthly_debts: 3000, property_price: 4_500_000 }, said), ["property_price"]);
  assert.deepEqual(ungroundedFields({ term_years: 25 }, "yes that's fine", { term_years: [25] }), []);
});
