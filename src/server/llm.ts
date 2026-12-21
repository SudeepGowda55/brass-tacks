import type { ChatMessage, ToolCall } from "./types.ts";

type Provider = "groq" | "bedrock" | "mistral" | "openai";

const PROVIDERS: Record<Provider, { baseUrl: string; keyEnv: string; models: string[] }> = {
  // Groq's free tier caps tokens per minute per model, so a busy demo falls through the list.
  groq: { baseUrl: "https://api.groq.com/openai/v1", keyEnv: "GROQ_API_KEY", models: ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"] },
  // Kimi K3.1 on Amazon Bedrock (Sydney): slower, but a separate quota, so the agent keeps talking when Groq is busy.
  bedrock: { baseUrl: "https://bedrock-runtime.ap-southeast-2.amazonaws.com/openai/v1", keyEnv: "AWS_BEARER_TOKEN_BEDROCK", models: ["global.moonshotai.kimi-k3.1"] },
  mistral: { baseUrl: "https://api.mistral.ai/v1", keyEnv: "MISTRAL_API_KEY", models: ["mistral-small-latest"] },
  openai: { baseUrl: "https://api.openai.com/v1", keyEnv: "OPENAI_API_KEY", models: ["gpt-5.4-mini"] },
};

export interface ToolSpec {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface Completion {
  content: string | null;
  tool_calls: ToolCall[];
  model: string;
  ms: number;
  usage: { prompt: number; completion: number };
}

export class LlmError extends Error {
  readonly status: number;
  readonly retryAfter?: number;
  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

interface Target {
  provider: Provider;
  baseUrl: string;
  key: string;
  model: string;
}

/**
 * Ordered list of models to try. LLM_PROVIDER is a comma list ("groq,mistral"); LLM_MODEL pins the first
 * provider to one model. Providers without a key are skipped.
 */
export function llmTargets(): Target[] {
  const names = (process.env.LLM_PROVIDER ?? "groq,bedrock").split(",").map((s) => s.trim()).filter(Boolean) as Provider[];
  // Bedrock is the safety net whenever its key is configured, even if LLM_PROVIDER names only Groq.
  if (process.env.AWS_BEARER_TOKEN_BEDROCK && !names.includes("bedrock")) names.push("bedrock");
  const out: Target[] = [];
  names.forEach((provider, i) => {
    const p = PROVIDERS[provider];
    if (!p) throw new Error(`Unknown LLM provider "${provider}"`);
    const key = process.env[p.keyEnv];
    if (!key) return;
    const models = i === 0 && process.env.LLM_MODEL ? [process.env.LLM_MODEL] : p.models;
    for (const model of models) out.push({ provider, baseUrl: p.baseUrl, key, model });
  });
  return out;
}

const coolingUntil = new Map<string, number>();

async function callOnce(t: Target, messages: ChatMessage[], tools: ToolSpec[]): Promise<Completion> {
  const started = Date.now();
  // OpenAI's newer models take max_completion_tokens; Groq and Mistral still take max_tokens.
  // Kimi reasons before it answers, so it needs room; OpenAI's newer models take max_completion_tokens.
  const limit = t.provider === "openai" ? { max_completion_tokens: 400 } : { max_tokens: t.provider === "bedrock" ? 2000 : 400 };
  const body: Record<string, unknown> = { model: t.model, messages, temperature: 0.3, ...limit };
  if (tools.length) Object.assign(body, { tools, tool_choice: "auto" });
  if (t.model.startsWith("openai/gpt-oss")) body.reasoning_effort = "low";
  const res = await fetch(`${t.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${t.key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(t.provider === "bedrock" ? 25_000 : 15_000),
  });
  if (!res.ok) {
    const text = await res.text();
    const retry = Number(res.headers.get("retry-after")) || undefined;
    throw new LlmError(`${t.provider}/${t.model} ${res.status}: ${text.slice(0, 200)}`, res.status, retry);
  }
  const data = await res.json();
  const msg = data.choices?.[0]?.message ?? {};
  return {
    content: msg.content ?? null, tool_calls: msg.tool_calls ?? [], model: `${t.provider}/${t.model}`, ms: Date.now() - started,
    usage: { prompt: data.usage?.prompt_tokens ?? 0, completion: data.usage?.completion_tokens ?? 0 },
  };
}

/** One OpenAI-compatible chat completion with tools, falling through the target list on rate limits and outages. */
export async function complete(messages: ChatMessage[], tools: ToolSpec[]): Promise<Completion> {
  const targets = llmTargets();
  if (!targets.length) throw new LlmError("No LLM API key configured", 503);
  let last: unknown;
  for (const t of targets) {
    const id = `${t.provider}/${t.model}`;
    if ((coolingUntil.get(id) ?? 0) > Date.now()) continue;
    try {
      return await callOnce(t, messages, tools);
    } catch (e) {
      last = e;
      const status = e instanceof LlmError ? e.status : 0;
      if (status === 429 || status === 404 || status >= 500 || status === 0) {
        coolingUntil.set(id, Date.now() + Math.min(((e as LlmError).retryAfter ?? 10) * 1000, 120_000));
        console.warn(`[llm] ${id} unavailable, trying the next model: ${(e as Error).message.slice(0, 160)}${(e as Error).message.includes("per day") ? " [daily cap]" : ""}`);
        continue;
      }
      throw e;
    }
  }
  throw last instanceof LlmError ? last : new LlmError("All models are cooling down after rate limits", 503);
}
