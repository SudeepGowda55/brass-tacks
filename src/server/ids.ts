import { randomBytes } from "node:crypto";

// Crockford-style alphabet: no I, L, O or U, so a reference read aloud over the phone can't be misheard.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function shortId(length = 6): string {
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => ALPHABET[b % 32]).join("");
}

export const newCallId = () => `call_${shortId(10)}`;
export const newCalcId = () => `calc_${shortId(8)}`;
export const newLeadId = () => `BT-${shortId(4)}`;
