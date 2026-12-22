import { z } from "zod";
import { fail, json, rateLimited } from "@/server/http.ts";
import { getStore } from "@/server/store.ts";
import { LEAD_STATUSES, type LeadStatus } from "@/server/types.ts";

export const runtime = "nodejs";

const body = z.object({ status: z.enum(LEAD_STATUSES as [LeadStatus, ...LeadStatus[]]) });

/** Move a lead between columns on the broker board. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = await rateLimited(req, "write");
  if (limited) return limited;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, `status must be one of ${LEAD_STATUSES.join(", ")}`);
  const lead = await getStore().updateLeadStatus((await params).id, parsed.data.status);
  return lead ? json({ id: lead.id, status: lead.status }) : fail(404, "unknown lead");
}
