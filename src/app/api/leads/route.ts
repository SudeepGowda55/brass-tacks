import { fail, json } from "@/server/http.ts";
import { getStore } from "@/server/store.ts";
import { maskPhones } from "@/server/transcript.ts";

export const runtime = "nodejs";

/** The broker board: newest leads first, each with its stored calculation and the call transcript. Call ids stay private: whoever has one can add turns to that call. */
export async function GET() {
  try {
    const leads = await getStore().listLeads(60);
    return json({
      leads: leads.map(({ call_id: _call, calculation: { call_id: _calcCall, ...calculation }, ...l }) => ({
        ...l,
        calculation,
        phone: maskPhone(l.phone),
        preferred_time: maskPhones(l.preferred_time, l.phone),
        summary: maskPhones(l.summary, l.phone),
        transcript: l.transcript.map((t) => ({ ...t, text: maskPhones(t.text, l.phone) })),
      })),
    });
  } catch (e) {
    return fail(500, (e as Error).message);
  }
}

/** Public demo: never show a full phone number on the shared board. */
function maskPhone(p: string) {
  const digits = p.replace(/\D/g, "");
  return digits.length < 7 ? "•••" : `${p.trim().slice(0, 4)} ••• ••${digits.slice(-2)}`;
}
