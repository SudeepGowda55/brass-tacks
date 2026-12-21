import raw from "../../rules/uae-mortgage.json" with { type: "json" };

export type Residency = "uae_national" | "expat_resident" | "non_resident";
export type Employment = "salaried" | "self_employed";

export interface Rule {
  id: string;
  title: string;
  kind: "regulation" | "lender_policy" | "illustrative" | "live";
  text: string;
}

export interface RuleBook {
  version: string;
  jurisdiction: string;
  source: { title: string; url: string; caution: string };
  ltv: {
    priceThreshold: number;
    firstHome: Record<"uae_national" | "expat_resident", { atOrBelowThreshold: number; aboveThreshold: number }>;
    secondHome: Record<"uae_national" | "expat_resident", number>;
    offPlan: number;
    nonResident: number;
  };
  dbr: { max: number; stressAddPercentagePoints: number };
  tenor: { maxYears: number; maxAgeAtMaturity: Record<Employment, number> };
  incomeMultipleCap: Record<Residency, number>;
  pricing: {
    fallbackRate: number;
    dldFee: number;
    mortgageRegistration: { rate: number; fixed: number };
  };
  rules: Rule[];
}

export const RULES = raw as RuleBook;

export function findRule(id: string, book: RuleBook = RULES): Rule | undefined {
  return book.rules.find((r) => r.id === id);
}
