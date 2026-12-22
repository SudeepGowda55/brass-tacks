import { RuleTester } from "@/components/rules/RuleTester";
import { Crane } from "@/components/site/Crane";
import { RULES } from "@/core/rules";
import evalJson from "@/data/eval.json";
import type { EvalReport } from "@/lib/data-types";
import { pageMeta } from "@/lib/site";

export const metadata = pageMeta(
  "/rules",
  "Rules, calculator and evaluation",
  "The UAE Central Bank mortgage limits Brass Tacks uses, kept in one JSON file; the exact calculator running in your browser; and how often the agent repeats the numbers correctly.",
);

const evalData = evalJson as EvalReport;

const KIND: Record<string, string> = { regulation: "CBUAE regulation", lender_policy: "Lender policy (assumed)", illustrative: "Illustrative", live: "Live from Huspy" };

export default function RulesPage() {
  return (
    <main className="page wrap">
      <header className="page-head">
        <Crane text="The rules file." className="page-title" />
        <p className="sec-copy">
          Every limit lives in <code>rules/uae-mortgage.json</code>, version {RULES.version}. Change a number there and the calculator follows without a code change.
          Source: <a href={RULES.source.url} target="_blank" rel="noreferrer">{RULES.source.title}</a>. {RULES.source.caution}
        </p>
      </header>

      <section className="rules-grid">
        {RULES.rules.map((r) => (
          <article key={r.id} className="rule plate">
            <div className="rule-top"><span className={`tag ${r.kind === "regulation" ? "ink" : r.kind === "lender_policy" ? "gold" : "glass"}`}>{KIND[r.kind]}</span><span className="mono small">{r.id}</span></div>
            <h3>{r.title}</h3>
            <p>{r.text}</p>
          </article>
        ))}
      </section>

      <section className="sec">
        <span className="tag glass">Try the calculator</span>
        <Crane as="h2" text="Same module, in your browser." className="sec-title" />
        <p className="sec-copy">This is the function behind the agent's <code>calculate_prequalification</code> tool, imported straight into the page. Push the income down until the debt burden limit takes over and floors turn coral.</p>
        <RuleTester />
      </section>

      <section className="sec">
        <span className="tag glass">Evaluation</span>
        <Crane as="h2" text="Does the agent say the right numbers?" className="sec-title" />
        <p className="sec-copy">{evalData.description}</p>
        {evalData.runs.length ? (
          <div className="eval-table plate">
            <table>
              <thead><tr><th>Check</th>{evalData.runs.map((r) => <th key={r.agent}>{r.agent}</th>)}</tr></thead>
              <tbody>
                {evalData.checks.map((c) => (
                  <tr key={c.id}><th>{c.label}</th>{evalData.runs.map((r) => <td key={r.agent} className="mono">{r.scores[c.id] ?? "–"}</td>)}</tr>
                ))}
              </tbody>
            </table>
            <p className="fine">{evalData.caveat}</p>
          </div>
        ) : <p className="empty">Evaluation not run yet.</p>}
      </section>

      <section className="sec">
        <span className="tag glass">API</span>
        <Crane as="h2" text="REST and MCP, same calculator." className="sec-title" />
        <div className="api-grid">
          <pre className="code plate mono">{`POST /api/calls                 start a call → { call_id, greeting }
POST /api/calls/:id/turn        { text } → { reply, events[], lead_id }
GET  /api/calls/:id             transcript
POST /api/stt                   multipart audio → { text }   (Deepgram, Whisper backup)
POST /api/tts                   { text } → audio/mpeg        (Fish Audio)
POST /api/prequalify            calculator only, no model
GET  /api/rules                 the rules file
GET  /api/rates                 Huspy's published rates (live, cached)
GET  /api/recent                latest calculations (answers only, no names)
GET  /api/leads                 broker board (phone numbers masked)
PATCH /api/leads/:id            { status }`}</pre>
          <pre className="code plate mono">{`# MCP server (stdio) for any MCP client
# the leads tools need DATABASE_URL in .env
npm run mcp

tools: calculate_prequalification
       explain_rule
       huspy_rates
       huspy_projects
       list_leads
       get_lead

{ "mcpServers": { "brass-tacks": {
    "command": "node",
    "args": ["--env-file-if-exists=.env", "mcp/server.ts"],
    "cwd": "/path/to/brass-tacks" } } }`}</pre>
        </div>
      </section>
    </main>
  );
}
