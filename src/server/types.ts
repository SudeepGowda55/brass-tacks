import type { PrequalInput, PrequalResult } from "../core/calculator.ts";

export type LeadStatus = "new" | "contacted" | "preapproved" | "lost";
export const LEAD_STATUSES: LeadStatus[] = ["new", "contacted", "preapproved", "lost"];

/** OpenAI-compatible chat message, as stored in a call's transcript. */
export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; content: string; tool_call_id: string; name?: string };

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface Call {
  id: string;
  started_at: string;
  messages: ChatMessage[];
  lead_id: string | null;
}

export interface Calculation {
  id: string;
  call_id: string | null;
  input: PrequalInput;
  result: PrequalResult;
  created_at: string;
}

export interface Lead {
  id: string;
  call_id: string | null;
  calc_id: string;
  name: string;
  phone: string;
  preferred_time: string;
  summary: string;
  status: LeadStatus;
  synthetic: boolean;
  created_at: string;
  updated_at: string;
}

export interface LeadView extends Lead {
  calculation: Calculation;
  transcript: Array<{ role: "user" | "assistant"; text: string }>;
}

export interface Store {
  createCall(greeting: string): Promise<Call>;
  getCall(id: string): Promise<Call | null>;
  saveMessages(callId: string, messages: ChatMessage[]): Promise<void>;
  saveCalculation(callId: string | null, input: PrequalInput, result: PrequalResult): Promise<Calculation>;
  getCalculation(id: string): Promise<Calculation | null>;
  /** Creates the call's lead, or returns the one it already has (a retried tool call never makes a second card). */
  createLead(lead: Omit<Lead, "id" | "status" | "created_at" | "updated_at">): Promise<{ lead: Lead; created: boolean }>;
  listLeads(limit?: number): Promise<LeadView[]>;
  getLead(id: string): Promise<LeadView | null>;
  updateLeadStatus(id: string, status: LeadStatus): Promise<Lead | null>;
  /** Fixed-window counter used for rate limits; returns the count after this hit. */
  hit(key: string, windowSeconds: number): Promise<number>;
}
