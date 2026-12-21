/**
 * One plain mutable store drives the tower. The home page writes targets from real calculations;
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

export interface RecentCalc {
  id: string;
  created_at: string;
  input: { residency: string; monthly_income: number; monthly_debts: number; property_price: number; is_first_home: boolean; is_off_plan: boolean; age: number; term_years: number };
  result: {
    verdict: string; ltv_percent: number; max_loan: number; down_payment: number; monthly_payment: number; dbr_if_full_ltv_percent: number;
    stress_rate_percent: number; rate_percent: number; rate_label: string; affordable_price: number; huspy_loan_amount: number | null;
  };
}

export function targetsFor(c: RecentCalc): Pick<TowerTargets, "minDown" | "carried" | "scale"> {
  const price = c.input.property_price;
  const minDown = 1 - c.result.ltv_percent / 100;
  return { minDown, carried: Math.min(1 - minDown, c.result.max_loan / price), scale: Math.min(1.45, Math.max(0.7, Math.sqrt(price / 2_200_000))) };
}
