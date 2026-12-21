import { fallbackTurn } from "./fallback.ts";
import { complete, LlmError } from "./llm.ts";
import { SYSTEM_PROMPT } from "./prompt.ts";
import { forModel, runTool, TOOL_SPECS, type ToolEvent } from "./tools.ts";
import type { ChatMessage, Store } from "./types.ts";

const MAX_TOOL_ROUNDS = 4;
export const MAX_CALL_MESSAGES = 90;

export interface TurnResult {
  reply: string;
  events: ToolEvent[];
  lead_id: string | null;
  model: string;
  llm_ms: number;
  tokens: number;
}

export class TurnError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function contextOf(history: ChatMessage[]) {
  const said = (role: "user" | "assistant") =>
    history.filter((m) => m.role === role && typeof m.content === "string").map((m) => m.content).join("\n");
  return { buyerText: said("user"), agentText: said("assistant") };
}

const spell = (id: string) => id.replace("-", "").split("").join(" ").replace(/^B T /, "B T dash ");

/**
 * The model may only say what the tools did. A booking claim without a booked lead is replaced with the next real
 * step, and any spoken reference is corrected to the lead id the server actually created.
 */
export function guardClaims(reply: string, events: ToolEvent[], leadId: string | null): string {
  const claimsBooking = /\b(booked|scheduled|reference|confirmed your callback)\b|\bB ?T ?(dash|-)/i.test(reply);
  if (claimsBooking && !leadId) {
    const asked = events.some((e) => e.name === "book_callback");
    return asked ? "I couldn't book that yet. What name, phone number and time should the consultant use?" : "Happy to book that. What name should the consultant ask for?";
  }
  if (leadId) reply = reply.replace(/\bB\s*T\s*(?:dash|-)\s*(?:[0-9A-Z]\s*){3}[0-9A-Z]\b/g, spell(leadId)).replace(/\bBT-[0-9A-Z]{4}\b/g, leadId);
  return reply.replace(/\s+/g, " ").trim();
}

/**
 * Spoken replies end at the first question: one question per turn is easier to answer on a call, and it also
 * trims the run-on repeats open models sometimes produce ("…off-plan?And could you share…").
 */
export function oneQuestion(reply: string): string {
  const text = reply.replace(/\s+/g, " ").trim();
  const q = text.indexOf("?");
  return q > 0 && q < text.length - 1 ? text.slice(0, q + 1) : text;
}

/** One buyer utterance in, one spoken reply out. Tool calls are run here, server-side, between model rounds. */
export async function runTurn(store: Store, callId: string, userText: string): Promise<TurnResult> {
  const call = await store.getCall(callId);
  if (!call) throw new TurnError("unknown call", 404);
  if (call.messages.length >= MAX_CALL_MESSAGES) throw new TurnError("this call is too long; start a new one", 409);

  const history: ChatMessage[] = [...call.messages, { role: "user", content: userText }];
  const events: ToolEvent[] = [];
  let reply = "";
  let model = "";
  let llmMs = 0;
  let tokens = 0;

  const useModel = process.env.AGENT_MODE !== "rules";
  try {
    if (!useModel) throw new LlmError("rules mode", 503);
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const allowTools = round < MAX_TOOL_ROUNDS;
      let c;
      try {
        c = await complete([{ role: "system", content: SYSTEM_PROMPT }, ...history], allowTools ? TOOL_SPECS : []);
      } catch (e) {
        // A malformed tool call from the model comes back as a 400; one retry usually fixes it.
        if (e instanceof LlmError && e.status === 400 && round === 0) {
          c = await complete([{ role: "system", content: SYSTEM_PROMPT }, ...history], TOOL_SPECS);
        } else throw e;
      }
      model = c.model;
      llmMs += c.ms;
      tokens += c.usage.prompt + c.usage.completion;

      if (c.tool_calls.length && allowTools) {
        history.push({ role: "assistant", content: c.content ?? null, tool_calls: c.tool_calls });
        for (const tc of c.tool_calls) {
          const ev = await runTool(store, callId, tc.function.name, tc.function.arguments, contextOf(history));
          events.push(ev);
          history.push({ role: "tool", tool_call_id: tc.id, name: tc.function.name, content: JSON.stringify(forModel(ev)) });
        }
        continue;
      }
      reply = oneQuestion(c.content ?? "");
      break;
    }
  } catch (e) {
    // Every model is rate limited or down: finish the call with the rules-only flow and the same tools.
    if (!(e instanceof LlmError) || process.env.AGENT_MODE === "model") throw e;
    const turnStart = history.findLastIndex((m) => m.role === "user");
    history.splice(turnStart + 1);
    const fb = await fallbackTurn(store, callId, history, contextOf(history));
    history.push(...fb.added);
    events.splice(0, events.length, ...fb.events);
    reply = fb.reply;
    model = "rules-fallback";
  }

  if (!reply) reply = "Sorry, I lost my train of thought. Could you say that again?";
  reply = guardClaims(reply, events, (await store.getCall(callId))?.lead_id ?? null);
  history.push({ role: "assistant", content: reply });
  await store.saveMessages(callId, history);

  const fresh = await store.getCall(callId);
  return { reply, events, lead_id: fresh?.lead_id ?? null, model, llm_ms: llmMs, tokens };
}
