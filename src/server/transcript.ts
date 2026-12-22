import type { ChatMessage } from "./types.ts";

/** The spoken part of a call: what the buyer said and what the agent said back. Text sent along with a tool call was never spoken. */
export function transcriptOf(messages: ChatMessage[]): Array<{ role: "user" | "assistant"; text: string }> {
  return messages.flatMap((m) =>
    (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim() && !(m.role === "assistant" && m.tool_calls?.length)
      ? [{ role: m.role, text: m.content.trim() }]
      : [],
  );
}

// 9 to 15 digits with spaces, dots, dashes or brackets. Comma-grouped amounts and ISO dates don't match.
const PHONE_LIKE = /(?<!\d)(?!\d{4}-\d\d-\d\d\b)\+?\d(?:[\s().-]*\d){8,14}/g;

/** Hides phone numbers in public text: the lead's own number however it was punctuated, then anything phone-like. */
export function maskPhones(text: string, phone = ""): string {
  const tail = phone.replace(/\D/g, "").slice(-7);
  const own = new RegExp(`\\+?(?:\\d[^\\p{L}\\d]*){0,8}${tail.split("").join("[^\\p{L}\\d]*")}`, "gu");
  return (tail.length === 7 ? text.replace(own, "•••") : text).replace(PHONE_LIKE, "•••");
}
