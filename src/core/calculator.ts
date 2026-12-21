import { RULES, type Employment, type Residency, type RuleBook } from "./rules.ts";

export interface PrequalInput {
  residency: Residency;
  employment?: Employment;
  monthly_income: number;
  monthly_debts: number;
  property_price: number;
  is_first_home: boolean;
  is_off_plan: boolean;
  age: number;
  term_years: number;
}

export type Binding = "ltv" | "dbr" | "income_cap";
export type Verdict = "within_limits" | "needs_larger_down_payment" | "not_eligible";

export interface Note {
  rule_id: string;
  text: string;
}

export interface PrequalResult {
  verdict: Verdict;
  ltv_percent: number;
  ltv_rule: string;
  max_loan: number;
  binding_limit: Binding;
  down_payment: number;
  term_years: number;
  max_term_allowed: number;
  rate_percent: number;
  stress_rate_percent: number;
  monthly_payment: number;
  dbr_percent: number;
  dbr_limit_percent: number;
  dbr_ok: boolean;
  dbr_if_full_ltv_percent: number;
  affordable_price: number;
  upfront_costs: { dld_fee: number; mortgage_registration: number; total_cash_needed: number };
  notes: Note[];
  rules_version: string;
  rate_label: string;
}

const round2 = (x: number) => Math.round(x * 100) / 100;
const round1 = (x: number) => Math.round(x * 10) / 10;
const floorTo = (x: number, step: number) => Math.max(0, Math.floor(x / step) * step);

/** Standard amortisation: payment for principal P at annual rate over n months. */
export function monthlyPayment(principal: number, annualRate: number, years: number): number {
  if (principal <= 0 || years <= 0) return 0;
  const r = annualRate / 12;
  const n = years * 12;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

/** Inverse of monthlyPayment: the principal a monthly payment can carry. */
export function principalFor(payment: number, annualRate: number, years: number): number {
  if (payment <= 0 || years <= 0) return 0;
  const r = annualRate / 12;
  const n = years * 12;
  if (r === 0) return payment * n;
  return (payment * (1 - Math.pow(1 + r, -n))) / r;
}

export function ltvFor(input: PrequalInput, book: RuleBook = RULES): { ltv: number; rule: string } {
  const { ltv } = book;
  if (input.is_off_plan) return { ltv: ltv.offPlan, rule: "ltv_off_plan" };
  if (input.residency === "non_resident") return { ltv: ltv.nonResident, rule: "ltv_non_resident" };
  if (!input.is_first_home) return { ltv: ltv.secondHome[input.residency], rule: "ltv_second_home" };
  const band = ltv.firstHome[input.residency];
  return {
    ltv: input.property_price <= ltv.priceThreshold ? band.atOrBelowThreshold : band.aboveThreshold,
    rule: "ltv_first_home",
  };
}

export function validateInput(input: PrequalInput): string[] {
  const errors: string[] = [];
  if (!(input.monthly_income > 0)) errors.push("monthly_income must be above zero");
  if (!(input.monthly_debts >= 0)) errors.push("monthly_debts cannot be negative");
  if (!(input.property_price > 0)) errors.push("property_price must be above zero");
  if (!(input.age >= 18 && input.age <= 90)) errors.push("age must be between 18 and 90");
  if (!(input.term_years >= 1 && input.term_years <= 40)) errors.push("term_years must be between 1 and 40");
  return errors;
}

export interface PricingOptions {
  /** Annual rate as a fraction, e.g. 0.0399. Defaults to the rules file's fallback rate. */
  rate?: number;
  /** Where the rate came from, e.g. "Huspy 3 yr fixed". */
  rateLabel?: string;
}

export function prequalify(input: PrequalInput, book: RuleBook = RULES, pricing: PricingOptions = {}): PrequalResult {
  const errors = validateInput(input);
  if (errors.length) throw new RangeError(errors.join("; "));

  const employment = input.employment ?? "salaried";
  const notes: Note[] = [];
  const rate = pricing.rate ?? book.pricing.fallbackRate;
  const stressRate = rate + book.dbr.stressAddPercentagePoints / 100;
  const dbrMax = book.dbr.max;

  const { ltv, rule: ltvRule } = ltvFor(input, book);
  const ltvLoan = input.property_price * ltv;
  notes.push({ rule_id: ltvRule, text: `Loan-to-value limit for this purchase is ${round1(ltv * 100)}% of the price.` });

  const maxTermAllowed = Math.max(
    0,
    Math.min(book.tenor.maxYears, book.tenor.maxAgeAtMaturity[employment] - Math.floor(input.age)),
  );
  const term = Math.min(Math.floor(input.term_years), maxTermAllowed);
  if (term < input.term_years) {
    notes.push({
      rule_id: "tenor",
      text: maxTermAllowed > 0
        ? `Term shortened from ${input.term_years} to ${term} years: maximum ${book.tenor.maxYears} years, repaid by age ${book.tenor.maxAgeAtMaturity[employment]}.`
        : `No term is possible: the loan must be repaid by age ${book.tenor.maxAgeAtMaturity[employment]}.`,
    });
  }

  const incomeCap = input.monthly_income * 12 * book.incomeMultipleCap[input.residency];
  const capacity = input.monthly_income * dbrMax - input.monthly_debts;
  const dbrLoan = principalFor(capacity, stressRate, term);

  const limits: Array<[Binding, number]> = [
    ["ltv", ltvLoan],
    ["dbr", dbrLoan],
    ["income_cap", incomeCap],
  ];
  const [binding, rawMax] = limits.reduce((a, b) => (b[1] < a[1] ? b : a));
  const maxLoan = term > 0 ? floorTo(rawMax, 1000) : 0;

  const stressedAtFullLtv = monthlyPayment(ltvLoan, stressRate, Math.max(term, 1));
  const dbrIfFullLtv = (input.monthly_debts + stressedAtFullLtv) / input.monthly_income;
  const stressedAtMax = monthlyPayment(maxLoan, stressRate, term);
  const dbrAtMax = (input.monthly_debts + stressedAtMax) / input.monthly_income;

  const priceByDbr = ltv > 0 ? dbrLoan / ltv : 0;
  const priceByIncome = ltv > 0 ? incomeCap / ltv : 0;
  let affordablePrice = term > 0 ? floorTo(Math.min(priceByDbr, priceByIncome), 1000) : 0;
  // Crossing the AED 5M line lowers a first-home LTV; keep the suggestion inside the band it was computed for.
  if (input.is_first_home && !input.is_off_plan && input.residency !== "non_resident") {
    const band = book.ltv.firstHome[input.residency];
    if (affordablePrice > book.ltv.priceThreshold && ltv === band.atOrBelowThreshold) {
      affordablePrice = floorTo(
        Math.max(book.ltv.priceThreshold, Math.min(dbrLoan, incomeCap) / band.aboveThreshold),
        1000,
      );
    }
  }

  let verdict: Verdict;
  if (term <= 0 || capacity <= 0 || maxLoan <= 0) {
    verdict = "not_eligible";
    if (capacity <= 0) {
      notes.push({
        rule_id: "dbr",
        text: `Existing debts already use ${round1((input.monthly_debts / input.monthly_income) * 100)}% of income, at or above the ${dbrMax * 100}% limit, so no mortgage payment fits.`,
      });
    }
  } else if (binding === "ltv") {
    verdict = "within_limits";
    notes.push({
      rule_id: "dbr",
      text: `At the stress-test rate of ${round2(stressRate * 100)}%, total debts would be ${round1(dbrIfFullLtv * 100)}% of income, within the ${dbrMax * 100}% limit.`,
    });
  } else {
    verdict = "needs_larger_down_payment";
    notes.push(
      binding === "dbr"
        ? {
            rule_id: "dbr",
            text: `Borrowing the full ${round1(ltv * 100)}% would put debts at ${round1(dbrIfFullLtv * 100)}% of income at the stress-test rate, above the ${dbrMax * 100}% limit. The most the income can carry is AED ${maxLoan.toLocaleString("en-US")}.`,
          }
        : {
            rule_id: "income_cap",
            text: `Total financing is capped at ${book.incomeMultipleCap[input.residency]} years of income, AED ${floorTo(incomeCap, 1000).toLocaleString("en-US")}.`,
          },
    );
    notes.push({
      rule_id: binding,
      text: `With the minimum down payment, a price up to about AED ${affordablePrice.toLocaleString("en-US")} fits these limits.`,
    });
  }

  const downPayment = input.property_price - maxLoan;
  const dldFee = input.property_price * book.pricing.dldFee;
  const registration = maxLoan > 0 ? maxLoan * book.pricing.mortgageRegistration.rate + book.pricing.mortgageRegistration.fixed : 0;
  notes.push({ rule_id: "down_payment_source", text: "The down payment must come from the buyer's own funds." });

  return {
    verdict,
    ltv_percent: round1(ltv * 100),
    ltv_rule: ltvRule,
    max_loan: maxLoan,
    binding_limit: binding,
    down_payment: Math.round(downPayment),
    term_years: term,
    max_term_allowed: maxTermAllowed,
    rate_percent: round2(rate * 100),
    stress_rate_percent: round2(stressRate * 100),
    monthly_payment: Math.round(monthlyPayment(maxLoan, rate, term)),
    dbr_percent: maxLoan > 0 ? round1(dbrAtMax * 100) : round1((input.monthly_debts / input.monthly_income) * 100),
    dbr_limit_percent: dbrMax * 100,
    dbr_ok: maxLoan > 0 && dbrAtMax <= dbrMax + 1e-9,
    dbr_if_full_ltv_percent: round1(dbrIfFullLtv * 100),
    affordable_price: affordablePrice,
    upfront_costs: {
      dld_fee: Math.round(dldFee),
      mortgage_registration: Math.round(registration),
      total_cash_needed: Math.round(downPayment + dldFee + registration),
    },
    notes,
    rules_version: book.version,
    rate_label: pricing.rateLabel ?? "fallback rate from the rules file",
  };
}
