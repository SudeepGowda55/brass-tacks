import { fail, json } from "@/server/http.ts";
import { getStore } from "@/server/store.ts";
import { maskPhones, transcriptOf } from "@/server/transcript.ts";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const call = await getStore().getCall((await params).id);
  if (!call) return fail(404, "unknown call");
  return json({ id: call.id, started_at: call.started_at, lead_id: call.lead_id, transcript: transcriptOf(call.messages).map((t) => ({ ...t, text: maskPhones(t.text) })) });
}
