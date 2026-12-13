export interface SampleCall {
  label: string;
  model: string;
  steps: Array<{ kind: "user" | "assistant" | "tool"; text?: string; name?: string; args?: string; result?: string }>;
}

export interface EvalReport {
  description: string;
  caveat: string;
  checks: Array<{ id: string; label: string }>;
  runs: Array<{ agent: string; scores: Record<string, string> }>;
}
