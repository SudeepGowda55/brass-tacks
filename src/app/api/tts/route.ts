import { z } from "zod";
import { fail, rateLimited } from "@/server/http.ts";
import { synthesize } from "@/server/voice.ts";

export const runtime = "nodejs";
export const maxDuration = 30;

const body = z.object({ text: z.string().trim().min(1).max(700) });

/** Text to speech for the agent's reply (Fish Audio, streamed mp3). 204 means: use the browser's own voice. */
export async function POST(req: Request) {
  const limited = await rateLimited(req, "tts");
  if (limited) return limited;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "send { text }");
  try {
    const res = await synthesize(parsed.data.text);
    if (!res) return new Response(null, { status: 204 });
    return new Response(res.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(502, "text-to-speech failed", { detail: (e as Error).message.slice(0, 160) });
  }
}
