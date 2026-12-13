"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Crane } from "@/components/site/Crane";
import { Slab } from "@/components/site/Slab";
import { SIM_BUYERS, simResults, targetsFor, tower } from "@/components/three/towerStore";
import { aed, verdictLabel } from "@/lib/format";

gsap.registerPlugin(ScrollTrigger);

// Start loading the 3D chunk while the page hydrates.
const sceneImport = import("@/components/three/TowerScene");
const TowerScene = dynamic(() => sceneImport, { ssr: false });

const CHAPTERS = [
  { k: "11:40 pm, Thursday", h: "A buyer calls when the consultants have gone home.", p: "Noor answers by voice. It asks the same questions a consultant asks on the first call, one at a time, and writes nothing down that the buyer didn't say." },
  { k: "Nine answers", h: "Residency, income, debts, price, age, term.", p: "Each answer becomes a floor. The tower is the price of the home; the model only listens. The numbers are checked against what was actually said before anything is calculated." },
  { k: "The rules decide", h: "Gold is your cash. Glass is what the bank lends.", p: "The LTV ring is set by the Central Bank band for this buyer. The debt burden line is the 50% limit at a stress rate two points higher. Floors the income can't carry turn coral and lift away. The model never does this maths." },
  { k: "Handover", h: "The consultant gets the whole case, not a phone number.", p: "If the buyer wants a call, the tower folds into a lead card: every answer, the stored calculation, the transcript and a short summary, on the broker board in seconds." },
];

export function Stage() {
  const [ready, setReady] = useState(false);
  const [sim, setSim] = useState(0);
  const [chapter, setChapter] = useState(-1);
  const stage = useRef<HTMLDivElement>(null);

  // Hero simulation: synthetic buyers through the real calculator, one every 6.5 s.
  useEffect(() => {
    let i = 0;
    const show = (n: number) => {
      if (tower.mode !== "sim") return;
      const b = SIM_BUYERS[n];
      Object.assign(tower.target, targetsFor(simResults[n], b.input.property_price), { built: 0, voice: 1, rules: 0, fold: 0 });
      setTimeout(() => tower.mode === "sim" && Object.assign(tower.target, { built: 1, voice: 0.35 }), 900);
      setTimeout(() => tower.mode === "sim" && Object.assign(tower.target, { rules: 1 }), 2600);
      setSim(n);
    };
    show(0);
    const id = setInterval(() => { i = (i + 1) % SIM_BUYERS.length; show(i); }, 6500);
    return () => clearInterval(id);
  }, []);

  // Scroll story: one scrubbed timeline tweening a plain object; targets are derived from it.
  useEffect(() => {
    const story = { p: 0 };
    const a = targetsFor(simResults[0], SIM_BUYERS[0].input.property_price);
    const b = targetsFor(simResults[1], SIM_BUYERS[1].input.property_price);
    const apply = () => {
      const p = story.p;
      const T = tower.target;
      if (p <= 0.001) {
        if (tower.mode === "story") { tower.mode = "sim"; Object.assign(T, { camHeight: 3.4, camDist: 15, camAngle: 0 }); }
        setChapter(-1);
        return;
      }
      tower.mode = "story";
      const c = Math.min(3, Math.floor(p));
      setChapter(c);
      const f = p - c;
      if (c === 0) Object.assign(T, a, { built: 0, voice: 1, rules: 0, fold: 0, camHeight: 1.6 + f, camDist: 12, camAngle: f * 0.6 });
      if (c === 1) Object.assign(T, a, { built: Math.min(1, f * 1.3), voice: 1 - f * 0.7, rules: 0, fold: 0, camHeight: 2.6 + f, camDist: 14, camAngle: 0.6 + f * 0.5 });
      if (c === 2) Object.assign(T, f < 0.5 ? a : b, { built: 1, voice: 0.2, rules: 1, fold: 0, camHeight: 3.6, camDist: 15, camAngle: 1.1 + f * 0.6 });
      if (c === 3) Object.assign(T, b, { built: 1, voice: 0.1, rules: 1 - f, fold: Math.min(1, f * 1.4), camHeight: 3.6 + f * 0.6, camDist: 15 + f * 2, camAngle: 1.7 + f * 0.4 });
    };
    const ctx = gsap.context(() => {
      gsap.timeline({
        scrollTrigger: { trigger: ".chapters", start: "top top", end: "bottom bottom", scrub: 0.6 },
        onUpdate: apply,
      }).to(story, { p: 4, ease: "none", duration: 4 });
    }, stage);
    return () => { ctx.revert(); tower.mode = "sim"; };
  }, []);

  const buyer = SIM_BUYERS[sim];
  const r = simResults[sim];

  return (
    <section className="stage" ref={stage}>
      <div className="stage-sticky">
        <div className={`stage-canvas ${ready ? "on" : ""}`}><TowerScene onReady={() => setReady(true)} /></div>
        <div className={`stage-legend ${chapter >= 2 || chapter === -1 ? "on" : ""} ${chapter >= 0 ? "story" : ""}`} aria-hidden="true">
          <span><i className="sw gold" />Down payment</span>
          <span><i className="sw glass" />Loan the income carries</span>
          <span><i className="sw coral" />Floors it can't carry</span>
        </div>
        <div className={`lead-fold ${chapter === 3 ? "on" : ""}`} aria-hidden={chapter !== 3}>
          <div className="lead-fold-top"><span className="tag ink">New lead</span><span className="mono">BT-7K2Q</span></div>
          <strong>Odile V. · Expat resident</strong>
          <dl>
            <div><dt>Income</dt><dd>{aed(15000)}/mo</dd></div>
            <div><dt>Price</dt><dd>{aed(2_200_000)}</dd></div>
            <div><dt>Max loan</dt><dd>{aed(simResults[1].max_loan)}</dd></div>
            <div><dt>Fits up to</dt><dd>{aed(simResults[1].affordable_price)}</dd></div>
          </dl>
          <p>DBR binds at the stress rate. Open to a larger down payment. Callback tomorrow 11:00.</p>
          <span className="mono small">synthetic lead</span>
        </div>
      </div>

      <div className="stage-over">
        <div className="hero">
          <div className="hero-flank">
            <Crane text="How much house" className="hero-l" />
            <div className="hero-gap" aria-hidden="true" />
            <Crane as="h2" text="can you carry?" className="hero-r" />
          </div>
          <div className="hero-foot">
            <p className="hero-copy">
              Brass Tacks is a voice agent for mortgage pre-qualification in the UAE. It asks the buyer the first-call questions,
              runs an exact calculator under the Central Bank rules, and hands a complete lead to a broker. The model talks; the code does the maths.
            </p>
            <div className="hero-cta">
              <Slab href="/call" variant="gold">Call Noor now <span aria-hidden="true">→</span></Slab>
              <Slab href="/board" variant="ghost">See the broker board</Slab>
            </div>
          </div>
          <aside className="hud plate" aria-live="polite">
            <div className="hud-top"><span className="tag">Simulation</span><span className="mono small">synthetic buyer {sim + 1}/{SIM_BUYERS.length} · real calculator</span></div>
            <div className="hud-who">{buyer.label}</div>
            <div className="hud-facts mono">{aed(buyer.input.monthly_income)}/mo · debts {aed(buyer.input.monthly_debts)} · price {aed(buyer.input.property_price)}</div>
            <dl className="hud-grid">
              <div><dt>Max loan</dt><dd>{aed(r.max_loan)}</dd></div>
              <div><dt>Down payment</dt><dd>{aed(r.down_payment)}</dd></div>
              <div><dt>Monthly</dt><dd>{aed(r.monthly_payment)}</dd></div>
              <div><dt>DBR at {r.stress_rate_percent}%</dt><dd className={r.dbr_if_full_ltv_percent > 50 ? "bad" : ""}>{r.dbr_if_full_ltv_percent}%</dd></div>
            </dl>
            <div className={`hud-verdict ${r.verdict}`}>{verdictLabel(r.verdict)} · LTV {r.ltv_percent}%</div>
          </aside>
        </div>

        <div className="chapters">
          {CHAPTERS.map((c, i) => (
            <div key={c.k} className={`chapter ${i % 2 ? "right" : "left"} ${chapter === i ? "on" : ""}`}>
              <div className="chapter-card plate">
                <span className="tag gold">{c.k}</span>
                <h3>{c.h}</h3>
                <p>{c.p}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
