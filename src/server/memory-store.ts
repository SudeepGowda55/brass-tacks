import type { PrequalInput, PrequalResult } from "../core/calculator.ts";
import { newCalcId, newCallId, newLeadId } from "./ids.ts";
import { SEED_LEADS, seedCalculation } from "./seed.ts";
import { transcriptOf } from "./transcript.ts";
import type { Calculation, Call, ChatMessage, Lead, LeadStatus, LeadView, Store } from "./types.ts";

/** In-process store for local runs, tests and the eval. Same behaviour as the Postgres store. */
export class MemoryStore implements Store {
  private calls = new Map<string, Call>();
  private calcs = new Map<string, Calculation>();
  private leads = new Map<string, Lead>();
  private counters = new Map<string, { window: number; count: number }>();
  private seededTranscripts = new Map<string, LeadView["transcript"]>();

  constructor(seed = true) {
    if (!seed) return;
    for (const s of SEED_LEADS) {
      const at = new Date(Date.now() - s.minutesAgo * 60_000).toISOString();
      const calc: Calculation = { id: newCalcId(), call_id: null, input: s.input, result: seedCalculation(s), created_at: at };
      this.calcs.set(calc.id, calc);
      const lead: Lead = {
        id: newLeadId(), call_id: null, calc_id: calc.id, name: s.name, phone: s.phone, preferred_time: s.preferred_time,
        summary: s.summary, status: s.status, synthetic: true, created_at: at, updated_at: at,
      };
      this.leads.set(lead.id, lead);
      this.seededTranscripts.set(lead.id, s.transcript);
    }
  }

  async createCall(greeting: string): Promise<Call> {
    const call: Call = { id: newCallId(), started_at: new Date().toISOString(), messages: [{ role: "assistant", content: greeting }], lead_id: null };
    this.calls.set(call.id, call);
    return structuredClone(call);
  }

  async getCall(id: string) {
    const c = this.calls.get(id);
    return c ? structuredClone(c) : null;
  }

  async saveMessages(callId: string, messages: ChatMessage[]) {
    const c = this.calls.get(callId);
    if (c) c.messages = structuredClone(messages);
  }

  async saveCalculation(callId: string | null, input: PrequalInput, result: PrequalResult) {
    const calc: Calculation = { id: newCalcId(), call_id: callId, input, result, created_at: new Date().toISOString() };
    this.calcs.set(calc.id, calc);
    return structuredClone(calc);
  }

  async getCalculation(id: string) {
    const c = this.calcs.get(id);
    return c ? structuredClone(c) : null;
  }

  async createLead(data: Omit<Lead, "id" | "status" | "created_at" | "updated_at">) {
    const call = data.call_id ? this.calls.get(data.call_id) : undefined;
    if (call?.lead_id) return { lead: structuredClone(this.leads.get(call.lead_id)!), created: false };
    const now = new Date().toISOString();
    const lead: Lead = { ...data, id: newLeadId(), status: "new", created_at: now, updated_at: now };
    this.leads.set(lead.id, lead);
    if (call) call.lead_id = lead.id;
    return { lead: structuredClone(lead), created: true };
  }

  private view(lead: Lead): LeadView {
    const calculation = this.calcs.get(lead.calc_id)!;
    const call = lead.call_id ? this.calls.get(lead.call_id) : undefined;
    const transcript = call ? transcriptOf(call.messages) : this.seededTranscripts.get(lead.id) ?? [];
    return structuredClone({ ...lead, calculation, transcript });
  }

  async listLeads(limit = 60) {
    return [...this.leads.values()]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit)
      .map((l) => this.view(l));
  }

  async getLead(id: string) {
    const l = this.leads.get(id);
    return l ? this.view(l) : null;
  }

  async updateLeadStatus(id: string, status: LeadStatus) {
    const l = this.leads.get(id);
    if (!l) return null;
    l.status = status;
    l.updated_at = new Date().toISOString();
    return structuredClone(l);
  }

  async hit(key: string, windowSeconds: number) {
    const window = Math.floor(Date.now() / 1000 / windowSeconds);
    const cur = this.counters.get(key);
    const next = cur && cur.window === window ? { window, count: cur.count + 1 } : { window, count: 1 };
    this.counters.set(key, next);
    return next.count;
  }
}
