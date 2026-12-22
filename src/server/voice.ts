import { toSpeech } from "../core/speech.ts";

export interface Transcript { text: string; ms: number; provider: "deepgram" }

// Words Deepgram should favour (its keyterm prompting).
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

/** Deepgram Nova-3, with one retry when it errors or times out. */
export async function transcribe(audio: Blob): Promise<Transcript> {
  try {
    return await deepgramTranscribe(audio);
  } catch (e) {
    console.warn(`[stt] Deepgram failed, trying once more: ${(e as Error).message.slice(0, 120)}`);
    return deepgramTranscribe(audio);
  }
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
