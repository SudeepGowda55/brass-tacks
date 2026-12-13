import type { ChatMessage } from "./types.ts";

/** The spoken part of a call: what the buyer said and what the agent said back (tool traffic left out). */
export function transcriptOf(messages: ChatMessage[]): Array<{ role: "user" | "assistant"; text: string }> {
  return messages.flatMap((m) =>
    (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim()
      ? [{ role: m.role, text: m.content.trim() }]
      : [],
  );
}
