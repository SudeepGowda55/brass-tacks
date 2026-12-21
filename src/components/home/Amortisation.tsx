"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useMemo, useRef, useState } from "react";
import { monthlyPayment } from "@/core/calculator";
import { aed } from "@/lib/format";

gsap.registerPlugin(ScrollTrigger);

const LOAN = 1_760_000;
const YEARS = 25;

/** The demo buyer's loan, year by year: scrolling draws the balance down and counts what the bank is paid. */
export function Amortisation({ rate: RATE, label }: { rate: number; label: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [year, setYear] = useState(0);
  const pay = monthlyPayment(LOAN, RATE, YEARS);

  const rows = useMemo(() => {
    const out: Array<{ y: number; balance: number; interest: number; principal: number }> = [{ y: 0, balance: LOAN, interest: 0, principal: 0 }];
    let bal = LOAN, ci = 0, cp = 0;
    for (let m = 1; m <= YEARS * 12; m++) {
      const int = bal * (RATE / 12);
      ci += int; cp += pay - int; bal -= pay - int;
      if (m % 12 === 0) out.push({ y: m / 12, balance: Math.max(0, bal), interest: ci, principal: cp });
    }
    return out;
  }, [pay]);

  const Wd = 900, H = 320;
  const x = (y: number) => (y / YEARS) * Wd;
  const yb = (v: number) => H - (v / LOAN) * (H - 20);
  const balancePath = rows.map((r, i) => `${i ? "L" : "M"}${x(r.y).toFixed(1)},${yb(r.balance).toFixed(1)}`).join(" ");
  const maxInt = rows[rows.length - 1].interest;
  const intPath = rows.map((r, i) => `${i ? "L" : "M"}${x(r.y).toFixed(1)},${(H - (r.interest / LOAN) * (H - 20)).toFixed(1)}`).join(" ");

  useEffect(() => {
    const ctx = gsap.context(() => {
      const st = { y: 0 };
      gsap.to(st, {
        y: YEARS, ease: "none",
        scrollTrigger: { trigger: root.current, start: "top 70%", end: "bottom 60%", scrub: 0.5 },
        onUpdate: () => setYear(st.y),
      });
    }, root);
    return () => ctx.revert();
  }, []);

  const yi = Math.min(YEARS, Math.floor(year));
  const cur = rows[yi];
  const clip = x(year);

  return (
    <div className="amort" ref={root}>
      <div className="amort-head">
        <div>
          <span className="tag glass">The maths, by year</span>
          <h2 className="sec-title">AED 1,760,000 over 25 years at {label}.</h2>
          <p className="sec-copy">The rate is read live from huspy.com. The loan is 80% of a AED 2.2 million first home. The calculator uses the standard amortisation formula, P × r / (1 − (1 + r)<sup>−n</sup>). Scroll to run the loan. The agent quotes the monthly figure; this is what sits behind it.</p>
        </div>
        <dl className="amort-stats tabular">
          <div><dt>Year</dt><dd>{yi}</dd></div>
          <div><dt>Monthly payment</dt><dd>{aed(pay)}</dd></div>
          <div><dt>Balance left</dt><dd>{aed(cur.balance)}</dd></div>
          <div><dt>Interest paid so far</dt><dd className="coral">{aed(cur.interest)}</dd></div>
        </dl>
      </div>
      <svg viewBox={`0 0 ${Wd} ${H + 30}`} className="amort-svg" role="img" aria-label="Loan balance falling from AED 1,760,000 to zero over 25 years, with cumulative interest rising">
        <defs>
          <clipPath id="amort-clip"><rect x="0" y="0" width={clip} height={H + 30} /></clipPath>
          <linearGradient id="amort-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#e9fffc" stopOpacity=".9" /><stop offset="1" stopColor="#e9fffc" stopOpacity=".1" /></linearGradient>
        </defs>
        {[0, 5, 10, 15, 20, 25].map((y) => (
          <g key={y}>
            <line x1={x(y)} x2={x(y)} y1={0} y2={H} stroke="rgba(3,35,39,.15)" />
            <text x={x(y)} y={H + 22} textAnchor={y === 25 ? "end" : y === 0 ? "start" : "middle"} className="amort-tick">{y}y</text>
          </g>
        ))}
        <path d={balancePath} fill="none" stroke="rgba(3,35,39,.18)" strokeWidth="2" strokeDasharray="4 6" />
        <g clipPath="url(#amort-clip)">
          <path d={`${balancePath} L${Wd},${H} L0,${H} Z`} fill="url(#amort-fill)" />
          <path d={balancePath} fill="none" stroke="#032327" strokeWidth="3" />
          <path d={intPath} fill="none" stroke="#ff4f45" strokeWidth="3" />
        </g>
        <circle cx={clip} cy={yb(cur.balance)} r="6" fill="#ffc23d" stroke="#032327" strokeWidth="2" />
        <text x={Wd - 4} y={H - (maxInt / LOAN) * (H - 20) - 10} textAnchor="end" className="amort-lab coral">interest paid</text>
        <text x="8" y="16" className="amort-lab">balance</text>
      </svg>
    </div>
  );
}
