import { prequalify, type PrequalInput } from "../core/calculator.ts";
import type { Residency } from "../core/rules.ts";

/**
 * Live reads from Huspy's public website, the same requests its own pages make for any visitor:
 * - the mortgage products and rates its calculator shows (from the site's JavaScript bundle),
 * - its affordability calculator (POST /api/v1/calculate-eligibility),
 * - its published UAE projects (the site's public content CDN).
 * Nothing is written to Huspy. Results are cached so a busy demo makes few requests.
 */

const UA = "BrassTacks-demo (+https://github.com/SudeepGowda55/brass-tacks)";
const SITE = "https://www.huspy.com";
// Huspy's site reads published content from Storyblok with this public, read-only token (it is in the script bundle huspy.com serves to every visitor).
const STORYBLOK = "https://api.storyblok.com/v2/cdn/stories?is_startpage=0&language=ae&starts_with=ae%2Fprojects&version=published&per_page=100&token=FQl4qopcAOgtiDYh15L8Bwtt";

export interface HuspyRate { label: string; percent: number }
export interface HuspyRates { products: HuspyRate[]; headline: HuspyRate; source: string; fetched_at: string; live: boolean }

// Last values read from huspy.com, used only if the live read fails.
const LAST_KNOWN: HuspyRate[] = [
  { label: "3 yr fixed", percent: 3.99 },
  { label: "5 yr fixed", percent: 4.19 },
  { label: "Variable", percent: 4.8 },
];

const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await load();
  cache.set(key, { at: Date.now(), value });
  return value;
}

const get = async (url: string) => {
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.text();
};

/** The products Huspy's mortgage calculator lists, read from the calculator page's own script bundle. */
export function huspyRates(): Promise<HuspyRates> {
  return cached("rates", 6 * 3600_000, async () => {
    const fallback = (): HuspyRates => ({ products: LAST_KNOWN, headline: LAST_KNOWN[0], source: `${SITE}/ae/mortgage-calculator (last known values)`, fetched_at: new Date().toISOString(), live: false });
    try {
      const html = await get(`${SITE}/ae/mortgage-calculator`);
      const app = html.match(/src="(\/_next\/static\/chunks\/pages\/_app-[^"]+\.js)"/)?.[1];
      if (!app) return fallback();
      const js = await get(SITE + app);
      const products = [...js.matchAll(/\{percentage:([\d.]+),label:"([^"]+)"\}/g)].map((m) => ({ percent: Number(m[1]), label: m[2] }));
      if (!products.length || products.some((p) => !(p.percent > 0 && p.percent < 20))) return fallback();
      return { products, headline: products[0], source: `${SITE}/ae/mortgage-calculator`, fetched_at: new Date().toISOString(), live: true };
    } catch {
      return fallback();
    }
  });
}

const RESIDENCY: Record<Residency, string> = { uae_national: "UAE NATIONAL", expat_resident: "UAE RESIDENT", non_resident: "NON RESIDENT" };

export interface HuspyCheck { loan_amount: number; max_emi: number; is_eligible: boolean; source: string; checked_at: string }

/** Huspy's own affordability calculator for the same buyer, for a side-by-side check. Null if it doesn't answer. */
export async function huspyEligibility(input: PrequalInput, termYears: number): Promise<HuspyCheck | null> {
  const body = {
    age: Math.round(input.age),
    monthlyIncome: Math.round(input.monthly_income),
    lengthOfLoan: Math.max(5, Math.min(25, Math.round(termYears))),
    residencyStatus: RESIDENCY[input.residency],
    liabilities: [{ monthly_amount: Math.round(input.monthly_debts) }],
  };
  return cached(`elig:${JSON.stringify(body)}`, 3600_000, async () => {
    try {
      const res = await fetch(`${SITE}/api/v1/calculate-eligibility`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": UA },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const d = await res.json();
      if (typeof d.loan_amount !== "number") return null;
      return { loan_amount: Math.round(d.loan_amount), max_emi: Math.round(d.max_emi), is_eligible: !!d.is_eligible, source: `${SITE}/ae/eligibility-calculator`, checked_at: new Date().toISOString() };
    } catch {
      return null;
    }
  });
}

export interface HuspyProject {
  name: string; area: string; emirate: string; developer: string; min_price: number;
  status: string; handover: string | null; bedrooms: string[]; url: string;
}

const EMIRATE: Record<string, string> = { dubai: "Dubai", abu_dhabi: "Abu Dhabi", rak: "Ras Al Khaimah", umm_al_quwain: "Umm Al Quwain", sharjah: "Sharjah", ajman: "Ajman" };

/** Huspy's published UAE projects (off-plan launches), from the same content feed its projects page renders. */
export function huspyProjects(): Promise<HuspyProject[]> {
  return cached("projects", 6 * 3600_000, async () => {
    const res = await fetch(STORYBLOK, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`projects ${res.status}`);
    const { stories } = await res.json();
    return (stories as Array<{ name: string; full_slug: string; content: Record<string, unknown> }>)
      .map((s) => {
        const c = s.content;
        const bedrooms = Array.isArray(c.bedroom) ? (c.bedroom as unknown[]).map(String) : [];
        return {
          name: s.name.trim(),
          area: String(c.area ?? "").trim(),
          emirate: EMIRATE[String(c.emirate ?? "")] ?? String(c.emirate ?? ""),
          developer: String(c.developer ?? "").trim(),
          min_price: Number(c.minPrice) || 0,
          status: String(c.status ?? ""),
          handover: typeof c.handoverDate === "string" && c.handoverDate ? c.handoverDate.slice(0, 7) : null,
          bedrooms,
          url: `${SITE}/${s.full_slug.replace(/^ae\//, "ae/")}`,
        };
      })
      .filter((p) => p.min_price > 0);
  });
}

/**
 * Huspy projects at or under the buyer's own budget whose starting price they could finance as an off-plan
 * purchase (50% LTV), checked with the same calculator, closest to the budget first.
 */
export async function projectsThatFit(input: PrequalInput, rate: number, emirate?: string, limit = 3) {
  const all = await huspyProjects();
  const wanted = emirate?.toLowerCase();
  return all
    .filter((p) => p.min_price <= input.property_price)
    .filter((p) => !wanted || p.emirate.toLowerCase().includes(wanted) || p.area.toLowerCase().includes(wanted))
    .map((p) => ({ p, r: prequalify({ ...input, property_price: p.min_price, is_off_plan: true }, undefined, { rate }) }))
    .filter(({ r }) => r.verdict === "within_limits")
    .sort((a, b) => b.p.min_price - a.p.min_price)
    .slice(0, limit)
    .map(({ p, r }) => ({ ...p, max_loan: r.max_loan, down_payment: r.down_payment, monthly_payment: r.monthly_payment }));
}
