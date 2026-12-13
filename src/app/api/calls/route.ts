import { fail, json, rateLimited } from "@/server/http.ts";
import { GREETING } from "@/server/prompt.ts";
import { getStore } from "@/server/store.ts";

export const runtime = "nodejs";

/** Start a call: returns the call id and the agent's greeting. */
export async function POST(req: Request) {
  const limited = await rateLimited(req, "call");
  if (limited) return limited;
  try {
    const call = await getStore().createCall(GREETING);
    return json({ call_id: call.id, greeting: GREETING }, 201);
  } catch (e) {
    return fail(500, (e as Error).message);
  }
}
