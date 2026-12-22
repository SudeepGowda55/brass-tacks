"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LeadView } from "@/server/types";
import { aed, residencyLabel, verdictLabel } from "@/lib/format";

type Status = LeadView["status"];
const COLUMNS: Array<{ id: Status; label: string }> = [
  { id: "new", label: "New" },
  { id: "contacted", label: "Contacted" },
  { id: "preapproved", label: "Pre-approved" },
  { id: "lost", label: "Lost" },
];

function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}

export function Board() {
  const [leads, setLeads] = useState<LeadView[] | null>(null);
  const [open, setOpen] = useState<LeadView | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [over, setOver] = useState<Status | null>(null);
  const known = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/leads", { cache: "no-store" });
    if (!res.ok) return;
    const data: { leads: LeadView[] } = await res.json();
    if (known.current) {
      const added = data.leads.filter((l) => !known.current!.has(l.id)).map((l) => l.id);
      if (added.length) setFresh((f) => new Set([...f, ...added]));
    }
    known.current = new Set(data.leads.map((l) => l.id));
    setLeads(data.leads);
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(load, 3000);
    return () => clearInterval(id);
  }, [load]);

  const move = async (id: string, status: Status) => {
    setLeads((ls) => ls?.map((l) => (l.id === id ? { ...l, status } : l)) ?? ls);
    await fetch(`/api/leads/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
  };

  if (!leads) return <p className="empty">Loading the board…</p>;

  return (
    <>
      <div className="board">
        {COLUMNS.map((c) => {
          const items = leads.filter((l) => l.status === c.id);
          const pipeline = items.reduce((s, l) => s + l.calculation.result.max_loan, 0);
          return (
            <section
              key={c.id}
              className={`col ${over === c.id ? "over" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setOver(c.id); }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); if (id) void move(id, c.id); }}
              aria-label={`${c.label} column`}
            >
              <header className="col-head">
                <strong>{c.label}</strong>
                <span className="mono small">{items.length} · {aed(pipeline)}</span>
              </header>
              <div className="col-body" data-lenis-prevent>
                {items.map((l) => {
                  const r = l.calculation.result;
                  const inp = l.calculation.input;
                  return (
                    <article
                      key={l.id}
                      className={`card plate ${fresh.has(l.id) ? "fresh" : ""} ${r.verdict}`}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", l.id)}
                      onClick={() => setOpen(l)}
                      onKeyDown={(e) => { if (e.key === "Enter") setOpen(l); }}
                      tabIndex={0}
                      aria-label={`Lead ${l.name}, ${verdictLabel(r.verdict)}`}
                    >
                      <div className="card-top">
                        <span className="mono small">{l.id}</span>
                        <span className="tag gold">from a call</span>
                      </div>
                      <h3>{l.name}</h3>
                      <p className="card-sub">{residencyLabel(inp.residency)} · {inp.is_off_plan ? "off-plan" : "ready"} · {aed(inp.property_price)}</p>
                      <dl>
                        <div><dt>Income</dt><dd>{aed(inp.monthly_income)}</dd></div>
                        <div><dt>Max loan</dt><dd>{aed(r.max_loan)}</dd></div>
                        <div><dt>DBR</dt><dd className={r.dbr_if_full_ltv_percent > 50 ? "bad" : ""}>{r.dbr_if_full_ltv_percent}%</dd></div>
                        <div><dt>Callback</dt><dd>{l.preferred_time}</dd></div>
                      </dl>
                      <p className="card-sum">{l.summary}</p>
                      <div className="card-foot">
                        <span className={`pill ${r.verdict}`}>{verdictLabel(r.verdict)}</span>
                        <span className="mono small">{ago(l.created_at)}</span>
                      </div>
                      <div className="card-move" onClick={(e) => e.stopPropagation()}>
                        {COLUMNS.filter((x) => x.id !== c.id).map((x) => (
                          <button key={x.id} onClick={() => void move(l.id, x.id)} aria-label={`Move to ${x.label}`}>{x.label}</button>
                        ))}
                      </div>
                    </article>
                  );
                })}
                {!items.length && <p className="col-empty">Drag a card here</p>}
              </div>
            </section>
          );
        })}
      </div>

      {open && (
        <div className="drawer-wrap" onClick={() => setOpen(null)}>
          <aside className="drawer plate" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Lead ${open.name}`} data-lenis-prevent>
            <button className="drawer-x" onClick={() => setOpen(null)} aria-label="Close">×</button>
            <span className="mono small">{open.id} · {open.calculation.id} · rules {open.calculation.result.rules_version}</span>
            <h2>{open.name}</h2>
            <p className="card-sub">{open.phone} · callback {open.preferred_time}</p>
            <p>{open.summary}</p>
            <h3>Calculation (stored when the buyer heard it)</h3>
            <table className="calc-table">
              <tbody>
                {([
                  ["Residency", residencyLabel(open.calculation.input.residency)],
                  ["Employment", open.calculation.input.employment ?? "salaried"],
                  ["Monthly income", aed(open.calculation.input.monthly_income)],
                  ["Monthly debts", aed(open.calculation.input.monthly_debts)],
                  ["Property price", aed(open.calculation.input.property_price)],
                  ["First home / off-plan", `${open.calculation.input.is_first_home ? "yes" : "no"} / ${open.calculation.input.is_off_plan ? "yes" : "no"}`],
                  ["Age, term asked → allowed", `${open.calculation.input.age}, ${open.calculation.input.term_years} → ${open.calculation.result.term_years} years`],
                  ["LTV", `${open.calculation.result.ltv_percent}% (${open.calculation.result.ltv_rule})`],
                  ["Maximum loan", `${aed(open.calculation.result.max_loan)} (binding: ${open.calculation.result.binding_limit})`],
                  ["Down payment", aed(open.calculation.result.down_payment)],
                  ["Monthly payment", `${aed(open.calculation.result.monthly_payment)} at ${open.calculation.result.rate_percent}% (${open.calculation.result.rate_label ?? "rate"})`],
                  ["DBR at stress rate", `${open.calculation.result.dbr_percent}% at ${open.calculation.result.stress_rate_percent}% (full LTV: ${open.calculation.result.dbr_if_full_ltv_percent}%)`],
                  ["Price that fits", aed(open.calculation.result.affordable_price)],
                  ["Cash needed", aed(open.calculation.result.upfront_costs.total_cash_needed)],
                ] as const).map(([k, v]) => <tr key={k}><th>{k}</th><td className="mono">{v}</td></tr>)}
              </tbody>
            </table>
            <ul className="notes">{open.calculation.result.notes.map((n, i) => <li key={i}><span className="tag">{n.rule_id}</span> {n.text}</li>)}</ul>
            {open.calculation.result.huspy_check && (
              <div className="huspy-check">
                <span className="tag gold">Live · huspy.com</span>
                <p>Huspy&apos;s own affordability calculator, asked for the same buyer: <b className="mono">{aed(open.calculation.result.huspy_check.loan_amount)}</b> maximum loan (ours, with the LTV cap and the stress test: <b className="mono">{aed(open.calculation.result.max_loan)}</b>).</p>
              </div>
            )}
            {!!open.calculation.result.huspy_projects?.length && (
              <div className="huspy-projects">
                <span className="mono small">Huspy off-plan projects at or under this price (50% down), live:</span>
                <ul>{open.calculation.result.huspy_projects.map((p) => <li key={p.url}><a href={p.url} target="_blank" rel="noreferrer">{p.name}</a> <span>{p.area} · from {aed(p.min_price)}, {aed(p.down_payment)} down{p.handover ? ` · handover ${p.handover}` : ""}</span></li>)}</ul>
              </div>
            )}
            <h3>Transcript</h3>
            <div className="mini-log">
              {open.transcript.map((t, i) => <p key={i} className={t.role}><b className="mono">{t.role === "user" ? "Buyer" : "Noor"}</b> {t.text}</p>)}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
