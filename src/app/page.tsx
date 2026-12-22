import { Amortisation } from "@/components/home/Amortisation";
import { huspyRates } from "@/server/huspy";
import { Stage } from "@/components/home/Stage";
import { Crane } from "@/components/site/Crane";
import { Slab } from "@/components/site/Slab";
import { pageMeta } from "@/lib/site";
import sample from "@/data/sample-call.json";
import type { SampleCall } from "@/lib/data-types";

const trace = sample as SampleCall;

export const metadata = {
  ...pageMeta(
    "/",
    "Mortgage pre-qualification by voice, with exact maths",
    "A voice agent that pre-qualifies UAE home buyers under the Central Bank rules with an exact calculator and drops a complete lead on a broker board. Independent demo.",
  ),
  title: { absolute: "Brass Tacks · Mortgage pre-qualification by voice, with exact maths" },
};

const PLUGS = [
  { k: "Huspy.ai on WhatsApp", p: "Huspy already answers eligibility questions in text. The same tools give that bot a phone line: one calculator, one rules file, one lead format, in two channels." },
  { k: "Broker Portal", p: "book_callback writes a case a consultant can open: answers, stored calculation, transcript and summary. Pointing it at the portal's case API instead of this board is one adapter." },
  { k: "Client Vault", p: "A pre-qualified buyer is the right moment to send the document checklist. The lead already knows residency and employment type, so the list can be the right one." },
  { k: "Spain and Italy", p: "The limits live in one JSON file. A second rules file for Banco de España or Banca d'Italia guidance changes the numbers without touching the agent." },
];

export const revalidate = 3600;

export default async function Home() {
  const rates = await huspyRates();
  return (
    <main className="home">
      <Stage />

      <section className="sec wrap">
        <div className="trace-grid">
          <div>
            <span className="tag glass">Inside one call</span>
            <Crane as="h2" text="The model listens. The tools answer." className="sec-title" />
            <p className="sec-copy">
              Noor has four tools: <code>calculate_prequalification</code>, <code>explain_rule</code>, <code>find_huspy_projects</code> and <code>book_callback</code>. Every amount it says comes back from
              the calculator. Before the calculator runs, the server checks that each number was actually said by the buyer, so the model can't fill a gap with a guess.
              A lead can only be booked from a calculation stored on the same call, and a call can only make one lead.
            </p>
            <ul className="facts">
              <li><b>Grounding check</b> on income, debts, price, age and term against the buyer&apos;s own words.</li>
              <li><b>Stored calculation</b>: the broker sees the numbers the buyer heard, not a model&apos;s retelling.</li>
              <li><b>Rules fallback</b>: if every model is rate limited, a plain state machine finishes the call with the same tools.</li>
            </ul>
          </div>
          <div className="trace plate" data-lenis-prevent aria-label="Transcript and tool calls from a recorded call">
            <div className="trace-top"><span className="tag">{trace.label}</span><span className="mono small">{trace.model}</span></div>
            <ol>
              {trace.steps.map((s, i) => (
                <li key={i} className={`step ${s.kind}`}>
                  {s.kind === "tool" ? (
                    <pre className="mono"><span className="fn">{s.name}</span>({s.args}){"\n"}<span className="ret">→ {s.result}</span></pre>
                  ) : (
                    <p><b>{s.kind === "user" ? "Buyer" : "Noor"}</b> {s.text}</p>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="sec wrap"><Amortisation rate={rates.headline.percent / 100} label={`Huspy's ${rates.headline.label} rate of ${rates.headline.percent}%`} /></section>

      <section className="sec wrap">
        <span className="tag glass">Where it plugs in</span>
        <Crane as="h2" text="Built around what Huspy already runs." className="sec-title" />
        <div className="plugs">
          {PLUGS.map((p) => (
            <article key={p.k} className="plug plate">
              <h3>{p.k}</h3>
              <p>{p.p}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="sec wrap cta">
        <Crane as="h2" text="Talk to it. Then open the board." className="sec-title big" />
        <p className="sec-copy">Use your microphone or type. Answer the questions about your own plans, ask which Huspy projects fit your budget, then ask for a callback and watch the card land on the board.</p>
        <div className="hero-cta">
          <Slab href="/call" variant="gold">Call Noor <span aria-hidden="true">→</span></Slab>
          <Slab href="/rules" variant="ghost">Read the rules file</Slab>
        </div>
      </section>
    </main>
  );
}
