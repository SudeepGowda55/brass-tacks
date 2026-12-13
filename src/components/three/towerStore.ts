import { prequalify, type PrequalInput, type PrequalResult } from "@/core/calculator";

/**
 * One plain mutable store drives the tower. The hero simulation and the scroll story write targets;
 * the render loop eases the live values toward them.
 */
export interface TowerTargets {
  /** Share of the price the buyer must bring at minimum (1 - LTV). Gold floors. */
  minDown: number;
  /** Share of the price the buyer's income can carry as a loan. Glass floors. */
  carried: number;
  /** 0..1: how many floors exist yet. */
  built: number;
  /** 0..1: strength of the buyer's voice particles. */
  voice: number;
  /** Tower height relative to a AED 2.2M reference. */
  scale: number;
  /** 0..1: rule markers (LTV ring, DBR plane) visible. */
  rules: number;
  /** 0..1: tower folds down into a lead card. */
  fold: number;
  /** Camera orbit angle offset (radians), height and distance. */
  camAngle: number;
  camHeight: number;
  camDist: number;
}

export const FLOORS = 22;

export const tower = {
  target: { minDown: 0.2, carried: 0.8, built: 1, voice: 0.3, scale: 1, rules: 1, fold: 0, camAngle: 0, camHeight: 3.4, camDist: 15 } as TowerTargets,
  live: { minDown: 0.2, carried: 0.8, built: 0, voice: 0, scale: 1, rules: 0, fold: 0, camAngle: 0, camHeight: 3.4, camDist: 15 } as TowerTargets,
  mode: "sim" as "sim" | "story",
  pulse: 0,
};

export function targetsFor(result: PrequalResult, price: number): Pick<TowerTargets, "minDown" | "carried" | "scale"> {
  const minDown = 1 - result.ltv_percent / 100;
  return { minDown, carried: Math.min(1 - minDown, result.max_loan / price), scale: Math.min(1.45, Math.max(0.7, Math.sqrt(price / 2_200_000))) };
}

export interface SimBuyer {
  label: string;
  input: PrequalInput;
}

const expat = { residency: "expat_resident", is_first_home: true, is_off_plan: false } as const;

/** Synthetic buyers for the hero simulation. The numbers on screen come from the real calculator. */
export const SIM_BUYERS: SimBuyer[] = [
  { label: "Expat, salaried, first home, ready", input: { ...expat, monthly_income: 35000, monthly_debts: 3000, property_price: 2_200_000, age: 34, term_years: 25 } },
  { label: "Expat, salaried, first home, ready", input: { ...expat, monthly_income: 15000, monthly_debts: 3000, property_price: 2_200_000, age: 34, term_years: 25 } },
  { label: "UAE national, first home, villa", input: { residency: "uae_national", is_first_home: true, is_off_plan: false, monthly_income: 68000, monthly_debts: 6000, property_price: 4_800_000, age: 36, term_years: 25 } },
  { label: "Expat, off-plan townhouse", input: { residency: "expat_resident", is_first_home: true, is_off_plan: true, monthly_income: 55000, monthly_debts: 0, property_price: 3_400_000, age: 44, term_years: 20 } },
  { label: "Expat, car loan and cards", input: { ...expat, monthly_income: 18000, monthly_debts: 4200, property_price: 1_900_000, age: 39, term_years: 25 } },
  { label: "Non-resident, apartment", input: { residency: "non_resident", is_first_home: true, is_off_plan: false, monthly_income: 90000, monthly_debts: 12000, property_price: 2_100_000, age: 48, term_years: 15 } },
];

export const simResults = SIM_BUYERS.map((b) => prequalify(b.input));
