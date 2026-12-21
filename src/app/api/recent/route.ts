import { fail, json } from "@/server/http.ts";
import { getStore } from "@/server/store.ts";

export const runtime = "nodejs";

/** The latest calculations from real calls, for the home page's live tower. Answers only: no names or numbers. */
export async function GET() {
  try {
    const calcs = await getStore().recentCalculations(12);
    return json({
      calculations: calcs.map((c) => ({
        id: c.id,
        created_at: c.created_at,
        input: c.input,
        result: {
          verdict: c.result.verdict, ltv_percent: c.result.ltv_percent, max_loan: c.result.max_loan, down_payment: c.result.down_payment,
          monthly_payment: c.result.monthly_payment, dbr_if_full_ltv_percent: c.result.dbr_if_full_ltv_percent, stress_rate_percent: c.result.stress_rate_percent,
          rate_percent: c.result.rate_percent, rate_label: c.result.rate_label, affordable_price: c.result.affordable_price,
          huspy_loan_amount: c.result.huspy_check?.loan_amount ?? null,
        },
      })),
    });
  } catch (e) {
    return fail(500, (e as Error).message);
  }
}
