import { fail, json } from "@/server/http.ts";
import { getStore } from "@/server/store.ts";

export const runtime = "nodejs";

/** The broker board: newest leads first, each with its stored calculation and the call transcript. */
export async function GET() {
  try {
    const leads = await getStore().listLeads(60);
    return json({ leads: leads.map((l) => ({ ...l, phone: maskPhone(l.phone) })) });
  } catch (e) {
    return fail(500, (e as Error).message);
  }
}

/** Public demo: never show a full phone number on the shared board. */
function maskPhone(p: string) {
  const digits = p.replace(/\D/g, "");
  return digits.length < 7 ? "•••" : `${p.trim().slice(0, 4)} ••• ••${digits.slice(-2)}`;
}
