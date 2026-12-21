import { fail, json, rateLimited } from "@/server/http.ts";
import { calculateLive, prequalSchema } from "@/server/tools.ts";

export const runtime = "nodejs";

/** The calculator on its own, no model involved: same input as the agent's tool, at Huspy's live rate, with Huspy's own check. */
export async function POST(req: Request) {
  const limited = await rateLimited(req, "write");
  if (limited) return limited;
  const parsed = prequalSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid input", { issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
  try {
    return json({ input: parsed.data, result: await calculateLive(parsed.data) });
  } catch (e) {
    return fail(400, (e as Error).message);
  }
}
