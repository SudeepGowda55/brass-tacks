"use client";

import { useEffect, useMemo, useState } from "react";
import { prequalify, type PrequalInput } from "@/core/calculator";
import { aed, verdictLabel } from "@/lib/format";

const START: PrequalInput = { residency: "expat_resident", employment: "salaried", monthly_income: 35000, monthly_debts: 3000, property_price: 2_200_000, is_first_home: true, is_off_plan: false, age: 34, term_years: 25 };
const FLOORS = 20;

/** The agent's calculator, running in the browser from the same module the server uses. */
export function RuleTester() {
  const [v, setV] = useState<PrequalInput>(START);
  const [rate, setRate] = useState<{ rate: number; rateLabel: string } | null>(null);
  useEffect(() => {
    fetch("/api/rates").then((x) => x.json()).then((d) => setRate({ rate: d.headline.percent / 100, rateLabel: `Huspy ${d.headline.label}` })).catch(() => {});
  }, []);
  const r = useMemo(() => { try { return prequalify(v, undefined, rate ?? undefined); } catch { return null; } }, [v, rate]);
  const set = <K extends keyof PrequalInput>(k: K, x: PrequalInput[K]) => setV((s) => ({ ...s, [k]: x }));
  const num = (k: "monthly_income" | "monthly_debts" | "property_price" | "age" | "term_years", label: string, min: number, max: number, step: number) => (
    <label className="rt-field">
      <span>{label}<b className="mono">{k === "age" || k === "term_years" ? v[k] : aed(v[k])}</b></span>
      <input type="range" min={min} max={max} step={step} value={v[k]} onChange={(e) => set(k, Number(e.target.value))} />
    </label>
  );
  const gold = r ? Math.round((1 - r.ltv_percent / 100) * FLOORS) : 0;
  const glass = r ? Math.round((r.max_loan / v.property_price) * FLOORS) : 0;

  return (
    <div className="rt plate">
      <div className="rt-form">
        <div className="seg" role="radiogroup" aria-label="Residency">
          {(["uae_national", "expat_resident", "non_resident"] as const).map((x) => (
            <button key={x} role="radio" aria-checked={v.residency === x} className={v.residency === x ? "on" : ""} onClick={() => set("residency", x)}>
              {{ uae_national: "UAE national", expat_resident: "Expat resident", non_resident: "Non-resident" }[x]}
            </button>
          ))}
        </div>
        <div className="seg">
          <button className={v.is_first_home ? "on" : ""} onClick={() => set("is_first_home", !v.is_first_home)}>{v.is_first_home ? "First home" : "Second home"}</button>
          <button className={v.is_off_plan ? "on" : ""} onClick={() => set("is_off_plan", !v.is_off_plan)}>{v.is_off_plan ? "Off-plan" : "Ready"}</button>
          <button className={v.employment === "self_employed" ? "on" : ""} onClick={() => set("employment", v.employment === "self_employed" ? "salaried" : "self_employed")}>{v.employment === "self_employed" ? "Self-employed" : "Salaried"}</button>
        </div>
        {num("monthly_income", "Monthly income", 5000, 150000, 1000)}
        {num("monthly_debts", "Monthly debts", 0, 40000, 250)}
        {num("property_price", "Property price", 300000, 12000000, 50000)}
        {num("age", "Age", 21, 70, 1)}
        {num("term_years", "Term asked (years)", 5, 30, 1)}
      </div>
      {r && (
        <div className="rt-out">
          <div className="rt-tower" aria-hidden="true">
            {Array.from({ length: FLOORS }, (_, i) => <i key={i} className={i < gold ? "gold" : i < gold + glass ? "glass" : "coral"} />).reverse()}
          </div>
          <div>
            <div className={`case-verdict ${r.verdict}`}>{verdictLabel(r.verdict)}</div>
            <dl className="case-grid">
              <div><dt>Max loan</dt><dd>{aed(r.max_loan)}</dd></div>
              <div><dt>Binding limit</dt><dd>{r.binding_limit}</dd></div>
              <div><dt>Down payment</dt><dd>{aed(r.down_payment)}</dd></div>
              <div><dt>Monthly at {r.rate_percent}%</dt><dd>{aed(r.monthly_payment)}</dd></div>
              <div><dt>LTV</dt><dd>{r.ltv_percent}%</dd></div>
              <div><dt>DBR at {r.stress_rate_percent}%</dt><dd className={r.dbr_ok ? "" : "bad"}>{r.dbr_percent}%</dd></div>
              <div><dt>Term allowed</dt><dd>{r.term_years} yrs</dd></div>
              <div><dt>Price that fits</dt><dd>{aed(r.affordable_price)}</dd></div>
            </dl>
            <ul className="notes">{r.notes.map((n, i) => <li key={i}><span className="tag">{n.rule_id}</span> {n.text}</li>)}</ul>
          </div>
        </div>
      )}
    </div>
  );
}
