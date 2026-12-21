import { json } from "@/server/http.ts";
import { huspyRates } from "@/server/huspy.ts";

export const runtime = "nodejs";

/** Huspy's published mortgage products and rates, read live from huspy.com (cached for six hours). */
export async function GET() {
  return json(await huspyRates());
}
