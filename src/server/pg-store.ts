import pg from "pg";
import type { PrequalInput } from "../core/calculator.ts";
import { newCalcId, newCallId, newLeadId } from "./ids.ts";
import { transcriptOf } from "./transcript.ts";
import type { Calculation, Call, StoredResult, ChatMessage, Lead, LeadStatus, LeadView, Store } from "./types.ts";

const SCHEMA = `
create table if not exists bt_calls (
  id text primary key,
  started_at timestamptz not null default now(),
  messages jsonb not null default '[]',
  lead_id text
);
create table if not exists bt_calculations (
  id text primary key,
  call_id text references bt_calls(id) on delete cascade,
  input jsonb not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);
create table if not exists bt_leads (
  id text primary key,
  call_id text unique references bt_calls(id) on delete cascade,
  calc_id text not null references bt_calculations(id),
  name text not null,
  phone text not null,
  preferred_time text not null,
  summary text not null,
  status text not null default 'new' check (status in ('new','contacted','preapproved','lost')),
  synthetic boolean not null default false,
  seed_transcript jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bt_leads_created on bt_leads (created_at desc);
create table if not exists bt_rate (
  key text not null,
  window_start bigint not null,
  count integer not null,
  primary key (key, window_start)
);`;

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

export class PgStore implements Store {
  private pool: pg.Pool;
  private ready: Promise<void>;

  constructor(connectionString: string) {
    this.pool = new pg.Pool({ connectionString, max: 3, idleTimeoutMillis: 10_000 });
    this.ready = this.migrate();
  }

  private async migrate() {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock(4620)");
      await client.query(SCHEMA);
      // Earlier versions seeded synthetic leads; the board now shows real calls only.
      await client.query("delete from bt_leads where synthetic = true");
      // One-time cleanup approved by the owner on 2026-12-21: an invented booking from a buggy test take and duplicate test calls.
      await client.query(
        "delete from bt_calls where id in (select call_id from bt_leads where id = any($1::text[]))",
        [["BT-HYR5", "BT-PZYF", "BT-X7PC", "BT-SCV8", "BT-5N1D", "BT-72V9"]],
      );
      await client.query("delete from bt_calculations c where c.call_id is null and not exists (select 1 from bt_leads l where l.calc_id = c.id)");
      await client.query("commit");
    } catch (e) {
      await client.query("rollback");
      throw e;
    } finally {
      client.release();
    }
  }

  private async q<T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params: unknown[] = []) {
    await this.ready;
    return this.pool.query<T>(sql, params);
  }

  async createCall(greeting: string): Promise<Call> {
    const messages: ChatMessage[] = [{ role: "assistant", content: greeting }];
    const { rows } = await this.q("insert into bt_calls (id, messages) values ($1,$2) returning *", [newCallId(), JSON.stringify(messages)]);
    return this.toCall(rows[0]);
  }

  async getCall(id: string) {
    const { rows } = await this.q("select * from bt_calls where id = $1", [id]);
    return rows[0] ? this.toCall(rows[0]) : null;
  }

  async saveMessages(callId: string, messages: ChatMessage[]) {
    await this.q("update bt_calls set messages = $2 where id = $1", [callId, JSON.stringify(messages)]);
  }

  async saveCalculation(callId: string | null, input: PrequalInput, result: StoredResult) {
    const { rows } = await this.q("insert into bt_calculations (id, call_id, input, result) values ($1,$2,$3,$4) returning *", [newCalcId(), callId, input, result]);
    return this.toCalc(rows[0]);
  }

  async getCalculation(id: string) {
    const { rows } = await this.q("select * from bt_calculations where id = $1", [id]);
    return rows[0] ? this.toCalc(rows[0]) : null;
  }

  async createLead(d: Omit<Lead, "id" | "status" | "created_at" | "updated_at">) {
    // call_id is unique, so a retried booking for the same call lands on the existing row.
    const ins = await this.q(
      `insert into bt_leads (id, call_id, calc_id, name, phone, preferred_time, summary, synthetic)
       values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (call_id) do nothing returning *`,
      [newLeadId(), d.call_id, d.calc_id, d.name, d.phone, d.preferred_time, d.summary, d.synthetic],
    );
    if (ins.rows[0]) {
      if (d.call_id) await this.q("update bt_calls set lead_id = $2 where id = $1", [d.call_id, ins.rows[0].id]);
      return { lead: this.toLead(ins.rows[0]), created: true };
    }
    const { rows } = await this.q("select * from bt_leads where call_id = $1", [d.call_id]);
    return { lead: this.toLead(rows[0]), created: false };
  }

  private viewSql = `
    select l.*, c.id as c_id, c.call_id as c_call_id, c.input as c_input, c.result as c_result, c.created_at as c_created_at,
           k.messages as k_messages
    from bt_leads l
    join bt_calculations c on c.id = l.calc_id
    left join bt_calls k on k.id = l.call_id`;

  async listLeads(limit = 60) {
    const { rows } = await this.q(`${this.viewSql} order by l.created_at desc limit $1`, [limit]);
    return rows.map((r) => this.toView(r));
  }

  async recentCalculations(limit = 12) {
    const { rows } = await this.q("select * from bt_calculations where call_id is not null order by created_at desc limit $1", [limit]);
    return rows.map((r) => this.toCalc(r));
  }

  async getLead(id: string) {
    const { rows } = await this.q(`${this.viewSql} where l.id = $1`, [id]);
    return rows[0] ? this.toView(rows[0]) : null;
  }

  async updateLeadStatus(id: string, status: LeadStatus) {
    const { rows } = await this.q("update bt_leads set status = $2, updated_at = now() where id = $1 returning *", [id, status]);
    return rows[0] ? this.toLead(rows[0]) : null;
  }

  async hit(key: string, windowSeconds: number) {
    const window = Math.floor(Date.now() / 1000 / windowSeconds);
    const { rows } = await this.q(
      `insert into bt_rate (key, window_start, count) values ($1,$2,1)
       on conflict (key, window_start) do update set count = bt_rate.count + 1 returning count`,
      [key, window],
    );
    if (Math.random() < 0.02) await this.q("delete from bt_rate where window_start < $1", [window - 2]);
    return rows[0].count as number;
  }

  private toCall(r: pg.QueryResultRow): Call {
    return { id: r.id, started_at: iso(r.started_at), messages: r.messages, lead_id: r.lead_id };
  }

  private toCalc(r: pg.QueryResultRow): Calculation {
    return { id: r.id, call_id: r.call_id, input: r.input, result: r.result, created_at: iso(r.created_at) };
  }

  private toLead(r: pg.QueryResultRow): Lead {
    return {
      id: r.id, call_id: r.call_id, calc_id: r.calc_id, name: r.name, phone: r.phone, preferred_time: r.preferred_time,
      summary: r.summary, status: r.status, synthetic: r.synthetic, created_at: iso(r.created_at), updated_at: iso(r.updated_at),
    };
  }

  private toView(r: pg.QueryResultRow): LeadView {
    return {
      ...this.toLead(r),
      calculation: { id: r.c_id, call_id: r.c_call_id, input: r.c_input, result: r.c_result, created_at: iso(r.c_created_at) },
      transcript: r.k_messages ? transcriptOf(r.k_messages) : r.seed_transcript ?? [],
    };
  }
}
