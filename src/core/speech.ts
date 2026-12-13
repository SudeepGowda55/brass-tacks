const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven",
  "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function underThousand(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} hundred`);
    n %= 100;
  }
  if (n >= 20) parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""));
  else if (n > 0 || parts.length === 0) parts.push(ONES[n]);
  return parts.join(" ");
}

/** 1760000 -> "one million seven hundred sixty thousand". Integers only. */
export function numberToWords(value: number): string {
  let n = Math.round(Math.abs(value));
  if (n === 0) return "zero";
  const scales: Array<[number, string]> = [[1e9, "billion"], [1e6, "million"], [1e3, "thousand"]];
  const out: string[] = [];
  for (const [size, name] of scales) {
    if (n >= size) {
      out.push(`${underThousand(Math.floor(n / size))} ${name}`);
      n %= size;
    }
  }
  if (n > 0) out.push(underThousand(n));
  return (value < 0 ? "minus " : "") + out.join(" ");
}

function decimalToWords(raw: string): string {
  const [whole, frac] = raw.replace(/,/g, "").split(".");
  const head = numberToWords(Number(whole));
  return frac ? `${head} point ${frac.split("").map((d) => ONES[Number(d)]).join(" ")}` : head;
}

/**
 * Rewrites text so a TTS voice reads money, percentages and acronyms the way a person would.
 * "AED 1,760,000" -> "one million seven hundred sixty thousand dirhams"; "42.5%" -> "forty-two point five percent".
 */
export function toSpeech(text: string): string {
  return text
    .replace(/\bAED\s?([\d,]+(?:\.\d+)?)(?:\s?([kKmM])\b)?/g, (_, num: string, unit?: string) => {
      const base = Number(num.replace(/,/g, ""));
      const scaled = unit ? base * (unit.toLowerCase() === "k" ? 1e3 : 1e6) : base;
      return `${numberToWords(scaled)} dirhams`;
    })
    .replace(/([\d,]+(?:\.\d+)?)\s?(?:AED|dirhams?)\b/gi, (_, num: string) => `${decimalToWords(num)} dirhams`)
    .replace(/(\d+(?:\.\d+)?)\s?%/g, (_, num: string) => `${decimalToWords(num)} percent`)
    .replace(/\bDBR\b/g, "debt burden ratio")
    .replace(/\bLTV\b/g, "loan to value")
    .replace(/\bDLD\b/g, "Dubai Land Department")
    .replace(/\bBT-([A-Z0-9]+)\b/g, (_, ref: string) => ref.split("").join(" "))
    .replace(/\b\d[\d,]*(?:\.\d+)?\b/g, (m) => decimalToWords(m));
}
