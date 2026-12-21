import { test } from "node:test";
import assert from "node:assert/strict";
import { monthlyPayment, prequalify, principalFor, type PrequalInput } from "../src/core/calculator.ts";
import { RULES } from "../src/core/rules.ts";
import { numberToWords, toSpeech } from "../src/core/speech.ts";

const base: PrequalInput = {
  residency: "expat_resident",
  monthly_income: 35000,
  monthly_debts: 3000,
  property_price: 2200000,
  is_first_home: true,
  is_off_plan: false,
  age: 34,
  term_years: 25,
};

test("amortisation matches the textbook formula", () => {
  // AED 1,600,000 over 25 years at 4.25% is AED 8,667.81 (worked example in the CBUAE summary).
  assert.equal(monthlyPayment(1_600_000, 0.0425, 25).toFixed(2), "8667.81");
  assert.equal(monthlyPayment(1_600_000, 0.0625, 25).toFixed(2), "10554.71");
  assert.ok(Math.abs(principalFor(monthlyPayment(900_000, 0.05, 20), 0.05, 20) - 900_000) < 1e-6);
});

test("expat first home under AED 5M: 80% LTV binds, DBR passes at the stress rate", () => {
  const r = prequalify(base);
  assert.equal(r.verdict, "within_limits");
  assert.equal(r.ltv_percent, 80);
  assert.equal(r.max_loan, 1_760_000);
  assert.equal(r.down_payment, 440_000);
  assert.equal(r.binding_limit, "ltv");
  assert.equal(r.monthly_payment, Math.round(monthlyPayment(1_760_000, 0.0399, 25)));
  assert.equal(r.stress_rate_percent, 5.99);
  assert.ok(r.dbr_ok);
  assert.equal(r.dbr_percent, r.dbr_if_full_ltv_percent);
  assert.ok(r.dbr_percent > 40 && r.dbr_percent < 42);
});

test("low income: DBR binds, the loan shrinks and a lower price is suggested", () => {
  const r = prequalify({ ...base, monthly_income: 15000 });
  assert.equal(r.verdict, "needs_larger_down_payment");
  assert.equal(r.binding_limit, "dbr");
  const capacity = 15000 * 0.5 - 3000;
  assert.equal(r.max_loan, Math.floor(principalFor(capacity, 0.0599, 25) / 1000) * 1000);
  assert.ok(r.dbr_percent <= 50);
  assert.ok(r.dbr_if_full_ltv_percent > 50);
  assert.ok(r.affordable_price < 2_200_000 && r.affordable_price > 800_000);
  assert.ok(r.notes.some((n) => n.rule_id === "dbr" && n.text.includes("above the 50% limit")));
});

test("LTV bands: national, above AED 5M, second home, off-plan, non-resident", () => {
  const rich = { monthly_income: 400000 };
  assert.equal(prequalify({ ...base, ...rich, residency: "uae_national" }).ltv_percent, 85);
  assert.equal(prequalify({ ...base, ...rich, property_price: 5_000_000 }).ltv_percent, 80);
  assert.equal(prequalify({ ...base, ...rich, property_price: 5_000_001 }).ltv_percent, 70);
  assert.equal(prequalify({ ...base, ...rich, residency: "uae_national", property_price: 6_000_000 }).ltv_percent, 75);
  assert.equal(prequalify({ ...base, ...rich, is_first_home: false }).ltv_percent, 60);
  assert.equal(prequalify({ ...base, ...rich, residency: "uae_national", is_first_home: false }).ltv_percent, 65);
  assert.equal(prequalify({ ...base, ...rich, is_off_plan: true, residency: "uae_national" }).ltv_rule, "ltv_off_plan");
  assert.equal(prequalify({ ...base, ...rich, residency: "non_resident" }).ltv_rule, "ltv_non_resident");
});

test("term is cut by the age limit and the 25-year cap", () => {
  const older = prequalify({ ...base, age: 52, term_years: 25 });
  assert.equal(older.term_years, 13);
  assert.ok(older.notes.some((n) => n.rule_id === "tenor"));
  assert.equal(prequalify({ ...base, term_years: 30 }).term_years, 25);
  assert.equal(prequalify({ ...base, age: 52, employment: "self_employed" }).term_years, 18);
  assert.equal(prequalify({ ...base, age: 66 }).verdict, "not_eligible");
});

test("income cap of seven years' income binds when money is cheap", () => {
  // At the 6.49% stress rate the DBR limit always bites first; with cheap money the cap takes over.
  const cheap = structuredClone(RULES);
  cheap.pricing.fallbackRate = 0.02;
  cheap.dbr.stressAddPercentagePoints = 0;
  const r = prequalify({ ...base, monthly_income: 20000, monthly_debts: 0, property_price: 4_000_000 }, cheap);
  assert.equal(r.binding_limit, "income_cap");
  assert.equal(r.max_loan, 20000 * 12 * 7);
});

test("debts at or above half of income leave no room for a mortgage", () => {
  const r = prequalify({ ...base, monthly_income: 10000, monthly_debts: 5000 });
  assert.equal(r.verdict, "not_eligible");
  assert.equal(r.max_loan, 0);
  assert.equal(r.dbr_ok, false);
});

test("upfront costs: DLD 4% of price, registration 0.25% of loan plus AED 290", () => {
  const r = prequalify(base);
  assert.equal(r.upfront_costs.dld_fee, 88_000);
  assert.equal(r.upfront_costs.mortgage_registration, 4_690);
  assert.equal(r.upfront_costs.total_cash_needed, 440_000 + 88_000 + 4_690);
});

test("rules come from the JSON file", () => {
  const edited = structuredClone(RULES);
  edited.ltv.firstHome.expat_resident.atOrBelowThreshold = 0.75;
  assert.equal(prequalify(base, edited).max_loan, 1_650_000);
});

test("bad input is rejected, not guessed", () => {
  assert.throws(() => prequalify({ ...base, monthly_income: 0 }), RangeError);
  assert.throws(() => prequalify({ ...base, age: 12 }), RangeError);
});

test("numbers are spoken the way a person says them", () => {
  assert.equal(numberToWords(1_760_000), "one million seven hundred sixty thousand");
  assert.equal(numberToWords(9772), "nine thousand seven hundred seventy-two");
  assert.equal(toSpeech("Max loan AED 1,760,000 and DBR 42.5%."), "Max loan one million seven hundred sixty thousand dirhams and debt burden ratio forty-two point five percent.");
  assert.equal(toSpeech("about 25 years"), "about twenty-five years");
});

test("a live rate replaces the fallback rate", () => {
  const r = prequalify(base, undefined, { rate: 0.0419, rateLabel: "Huspy 5 yr fixed" });
  assert.equal(r.rate_percent, 4.19);
  assert.equal(r.stress_rate_percent, 6.19);
  assert.equal(r.rate_label, "Huspy 5 yr fixed");
  assert.equal(r.monthly_payment, Math.round(monthlyPayment(1_760_000, 0.0419, 25)));
});
