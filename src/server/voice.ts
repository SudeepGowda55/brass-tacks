import { toSpeech } from "../core/speech.ts";

// Domain words passed to Whisper as a prompt, so it spells them the way the agent expects.
const STT_PROMPT = "UAE mortgage call with Huspy. Huspy projects, AED, dirhams, expat, UAE national, non-resident, salaried, self-employed, off-plan, Dubai Marina, Dubai Hills, JVC, 2.2 million, 35,000 a month.";

export async function transcribe(audio: Blob): Promise<{ text: string; ms: number }> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY is not set");
  const started = Date.now();
  const form = new FormData();
  form.append("file", audio, "speech.webm");
  form.append("model", "whisper-large-v3-turbo");
  form.append("language", "en");
  form.append("prompt", STT_PROMPT);
  form.append("response_format", "json");
  form.append("temperature", "0");
  const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`whisper ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return { text: String(data.text ?? "").trim(), ms: Date.now() - started };
}

/** Fish Audio TTS, streamed. Numbers and acronyms are rewritten into words first. Returns null when not configured. */
export async function synthesize(text: string): Promise<Response | null> {
  const key = process.env.FISH_API_KEY;
  if (!key) return null;
  const res = await fetch("https://api.fish.audio/v1/tts", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", model: process.env.FISH_MODEL || "s2.1-pro-free" },
    body: JSON.stringify({
      text: toSpeech(text),
      reference_id: process.env.FISH_VOICE_ID || "933563129e564b19a115bedd57b7406a",
      format: "mp3",
      latency: "balanced",
      normalize: true,
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok || !res.body) throw new Error(`fish ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}
