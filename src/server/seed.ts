import { prequalify, type PrequalInput } from "../core/calculator.ts";
import type { LeadStatus } from "./types.ts";

/** Synthetic leads so the broker board isn't empty. Every person and number here is invented. */
export interface SeedLead {
  name: string;
  phone: string;
  preferred_time: string;
  status: LeadStatus;
  minutesAgo: number;
  input: PrequalInput;
  summary: string;
  transcript: Array<{ role: "user" | "assistant"; text: string }>;
}

const expat = { residency: "expat_resident", is_first_home: true, is_off_plan: false } as const;

export const SEED_LEADS: SeedLead[] = [
  {
    name: "Twisha Kulkarni", phone: "+971 50 000 0142", preferred_time: "Tomorrow 10:00", status: "new", minutesAgo: 38,
    input: { ...expat, monthly_income: 42000, monthly_debts: 2500, property_price: 2_650_000, age: 31, term_years: 25 },
    summary: "Expat resident, salaried. First home, ready two-bed in Dubai Hills. Within limits at 80% LTV; wants fixed-rate options.",
    transcript: [{ role: "user", text: "I'm looking at a two-bedroom in Dubai Hills for 2.65 million." }],
  },
  {
    name: "Kaveh Rostami", phone: "+971 55 000 0388", preferred_time: "Today 18:30", status: "new", minutesAgo: 95,
    input: { ...expat, monthly_income: 18000, monthly_debts: 4200, property_price: 1_900_000, age: 39, term_years: 25 },
    summary: "Expat resident. Car loan and card debt limit the loan; DBR binds. Suggested price range shared; open to a larger down payment.",
    transcript: [{ role: "user", text: "Can I afford 1.9 million with my car loan?" }],
  },
  {
    name: "Mireille Haddad", phone: "+971 52 000 0917", preferred_time: "Thursday 12:00", status: "contacted", minutesAgo: 60 * 26,
    input: { residency: "expat_resident", is_first_home: true, is_off_plan: true, monthly_income: 55000, monthly_debts: 0, property_price: 3_400_000, age: 44, term_years: 20 },
    summary: "Off-plan townhouse, handover 2028. 50% LTV applies to off-plan; buyer has the cash. Asked about post-handover plans.",
    transcript: [{ role: "user", text: "It's an off-plan townhouse, handover in 2028." }],
  },
  {
    name: "Yousef Al Marri", phone: "+971 56 000 0605", preferred_time: "Sunday 09:00", status: "preapproved", minutesAgo: 60 * 70,
    input: { residency: "uae_national", is_first_home: true, is_off_plan: false, monthly_income: 68000, monthly_debts: 6000, property_price: 4_800_000, age: 36, term_years: 25 },
    summary: "UAE national, first home under AED 5M, 85% LTV. Within limits; pre-approval requested with two banks.",
    transcript: [{ role: "user", text: "Villa in Arabian Ranches, 4.8 million." }],
  },
  {
    name: "Ilse Brandvold", phone: "+971 50 000 0273", preferred_time: "Friday 16:00", status: "contacted", minutesAgo: 60 * 30,
    input: { residency: "non_resident", is_first_home: true, is_off_plan: false, monthly_income: 90000, monthly_debts: 12000, property_price: 2_100_000, age: 48, term_years: 15 },
    summary: "Non-resident (Oslo). 50% LTV by lender policy, 15-year term. Wants a call in Dubai time.",
    transcript: [{ role: "user", text: "I live in Oslo, buying an apartment on Palm Jumeirah." }],
  },
  {
    name: "Tomasz Wierzbicki", phone: "+971 58 000 0751", preferred_time: "Monday 11:00", status: "lost", minutesAgo: 60 * 120,
    input: { ...expat, monthly_income: 12000, monthly_debts: 6200, property_price: 1_200_000, age: 29, term_years: 25 },
    summary: "Existing debts above half of income, so no mortgage payment fits today. Advised to clear the personal loan first.",
    transcript: [{ role: "user", text: "I have a personal loan, is that a problem?" }],
  },
];

export const seedCalculation = (s: SeedLead) => prequalify(s.input);
