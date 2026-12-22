import { z } from "zod";
import { runTurn, TurnError } from "@/server/agent.ts";
import { fail, json, rateLimited } from "@/server/http.ts";
import { LlmError } from "@/server/llm.ts";
import { getStore } from "@/server/store.ts";

export const runtime = "nodejs";
export const maxDuration = 60;

const body = z.object({ text: z.string().trim().min(1).max(600) });

/** One buyer utterance (typed, or already transcribed) in; the agent's reply and any tool calls out. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = await rateLimited(req, "turn");
  if (limited) return limited;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "send { text } with 1 to 600 characters");
  try {
    return json(await runTurn(getStore(), (await params).id, parsed.data.text));
  } catch (e) {
    if (e instanceof TurnError) return fail(e.status, e.message);
    if (e instanceof LlmError) return fail(502, "the language model failed", { detail: e.message.slice(0, 160) });
    return fail(500, (e as Error).message);
  }
}
