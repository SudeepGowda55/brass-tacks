import { fail, json, rateLimited } from "@/server/http.ts";
import { transcribe } from "@/server/voice.ts";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_BYTES = 4 * 1024 * 1024;

/** Speech to text: multipart field "audio" (webm/ogg/mp4/wav). Deepgram Nova-3, Groq Whisper as backup. */
export async function POST(req: Request) {
  const limited = await rateLimited(req, "stt");
  if (limited) return limited;
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return fail(400, "send multipart form data with an audio file");
  if (audio.size > MAX_BYTES) return fail(413, "audio is longer than this demo accepts");
  try {
    return json(await transcribe(audio));
  } catch (e) {
    return fail(502, "speech-to-text failed", { detail: (e as Error).message.slice(0, 160) });
  }
}
