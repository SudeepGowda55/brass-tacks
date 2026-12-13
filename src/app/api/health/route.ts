import { RULES } from "@/core/rules.ts";
import { json } from "@/server/http.ts";
import { llmTargets } from "@/server/llm.ts";
import { databaseUrl } from "@/server/store.ts";

export const runtime = "nodejs";

export function GET() {
  return json({
    ok: true,
    rules_version: RULES.version,
    store: databaseUrl() ? "postgres" : "memory",
    models: llmTargets().map((t) => `${t.provider}/${t.model}`),
    tts: process.env.FISH_API_KEY ? "fish" : "browser",
  });
}
