import { RULES } from "@/core/rules.ts";
import { json } from "@/server/http.ts";

export const runtime = "nodejs";

export function GET() {
  return json(RULES);
}
