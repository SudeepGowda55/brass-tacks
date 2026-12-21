const WORD_NUMBERS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SCALES: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, mil: 1e6 };

/** Small word-number parser for what speech-to-text sometimes leaves as words ("thirty five thousand"). */
function wordsToNumbers(text: string): number[] {
  const out: number[] = [];
  const tokens = text.toLowerCase().replace(/-/g, " ").split(/[^a-z]+/);
  let current = 0;
  let total = 0;
  let seen = false;
  const flush = () => {
    if (seen) out.push(total + current);
    current = 0; total = 0; seen = false;
  };
  for (const t of tokens) {
    if (t in WORD_NUMBERS) { current += WORD_NUMBERS[t]; seen = true; }
    else if (t === "hundred" && seen) current *= 100;
    else if ((t === "thousand" || t === "million") && seen) { total += current * SCALES[t]; current = 0; }
    else if (t === "and" && seen) continue;
    else flush();
  }
  flush();
  return out;
}

/** Every number a person said, with scale words applied: "2.2 million" -> 2200000, "35k" -> 35000. */
export function numbersSaid(text: string): number[] {
  const out: number[] = [];
  const re = /(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|mn|million|mil|m)?\b/gi;
  for (const m of text.matchAll(re)) {
    const base = Number(m[1].replace(/,/g, ""));
    if (!Number.isFinite(base)) continue;
    out.push(base);
    if (m[2]) out.push(base * SCALES[m[2].toLowerCase()]);
  }
  if (/\bhalf a million\b/i.test(text)) out.push(500_000);
  return [...out, ...wordsToNumbers(text)];
}

/** Which callback details (name, phone) the model filled in without the buyer having said them. */
export function ungroundedContact(name: string, phone: string, buyerText: string): string[] {
  const words = new Set(buyerText.toLowerCase().match(/[\p{L}']+/gu) ?? []);
  const digits = buyerText.replace(/\D/g, "");
  const missing: string[] = [];
  const nameTokens = name.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  if (!nameTokens.length || !nameTokens.every((t) => words.has(t))) missing.push("name");
  const phoneDigits = phone.replace(/\D/g, "");
  if (phoneDigits.length < 7 || !digits.includes(phoneDigits.slice(-7))) missing.push("phone");
  return missing;
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.001);

/**
 * Checks that each numeric calculator input appears in something the buyer said.
 * Returns the names of fields the model seems to have made up.
 */
export function ungroundedFields(
  fields: Record<string, number>,
  buyerText: string,
  allowed: Partial<Record<string, number[]>> = {},
): string[] {
  const said = numbersSaid(buyerText);
  return Object.entries(fields)
    .filter(([name, value]) => !said.some((n) => close(n, value)) && !(allowed[name] ?? []).some((n) => close(n, value)))
    .map(([name]) => name);
}
