import { toSpeech } from "../core/speech.ts";

// Domain words passed to Whisper as a prompt, so it spells them the way the agent expects.
const STT_PROMPT = "UAE mortgage call with Huspy. Huspy projects, AED, dirhams, expat, UAE national, non-resident, salaried, self-employed, off-plan, Dubai Marina, Dubai Hills, JVC, 2.2 million, 35,000 a month.";

export interface Transcript { text: string; ms: number; provider: "groq" | "deepgram" }

async function groqTranscribe(audio: Blob): Promise<Transcript> {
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
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`whisper ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return { text: String(data.text ?? "").trim(), ms: Date.now() - started, provider: "groq" };
}

// Words Deepgram should favour (its keyterm prompting), mirroring the Whisper prompt.
const KEYTERMS = ["Huspy", "AED", "dirhams", "off-plan", "expat", "salaried", "self-employed", "non-resident", "Dubai Hills", "JVC"];

async function deepgramTranscribe(audio: Blob): Promise<Transcript> {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) throw new Error("DEEPGRAM_API_KEY is not set");
  const started = Date.now();
  const q = new URLSearchParams({ model: "nova-3", smart_format: "true", language: "en" });
  for (const k of KEYTERMS) q.append("keyterm", k);
  const res = await fetch(`https://api.deepgram.com/v1/listen?${q}`, {
    method: "POST",
    headers: { Authorization: `Token ${key}`, "Content-Type": audio.type || "audio/webm" },
    body: audio,
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`deepgram ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return { text: String(data.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? "").trim(), ms: Date.now() - started, provider: "deepgram" };
}

/** Deepgram Nova-3 first; Groq Whisper when Deepgram errors, times out or isn't configured. */
export async function transcribe(audio: Blob): Promise<Transcript> {
  if (process.env.DEEPGRAM_API_KEY) {
    try {
      return await deepgramTranscribe(audio);
    } catch (e) {
      console.warn(`[stt] Deepgram failed, using Groq Whisper: ${(e as Error).message.slice(0, 120)}`);
    }
  }
  return groqTranscribe(audio);
}

/** Fish Audio first, Deepgram Aura if Fish fails; null means "use the browser's voice". Numbers are spoken as words. */
export async function synthesize(text: string): Promise<Response | null> {
  try {
    const fish = await fishSpeak(text);
    if (fish) return fish;
  } catch (e) {
    console.warn(`[tts] Fish failed: ${(e as Error).message.slice(0, 120)}`);
  }
  return process.env.DEEPGRAM_API_KEY ? auraSpeak(text) : null;
}

async function auraSpeak(text: string): Promise<Response | null> {
  const res = await fetch("https://api.deepgram.com/v1/speak?model=aura-2-thalia-en&encoding=mp3", {
    method: "POST",
    headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: toSpeech(text) }),
    signal: AbortSignal.timeout(15_000),
  });
  return res.ok && res.body ? res : null;
}

async function fishSpeak(text: string): Promise<Response | null> {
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
