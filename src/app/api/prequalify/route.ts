import { prequalify } from "@/core/calculator.ts";
import { fail, json, rateLimited } from "@/server/http.ts";
import { prequalSchema } from "@/server/tools.ts";

export const runtime = "nodejs";

/** The calculator on its own, no model involved: same input as the agent's calculate_prequalification tool. */
export async function POST(req: Request) {
  const limited = await rateLimited(req, "write");
  if (limited) return limited;
  const parsed = prequalSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid input", { issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
  try {
    return json({ input: parsed.data, result: prequalify(parsed.data) });
  } catch (e) {
    return fail(400, (e as Error).message);
  }
}
