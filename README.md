# Brass Tacks

**Mortgage pre-qualification by voice, with exact maths.** A home buyer talks to Noor, a voice agent that asks the first-call questions, runs an exact calculator under the UAE Central Bank mortgage rules, books a consultant callback and drops a complete lead on a broker board. The model talks; the code does the maths.

Live: https://brass-tacks-omega.vercel.app · Call it: https://brass-tacks-omega.vercel.app/call · Broker board: https://brass-tacks-omega.vercel.app/board

Every UAE mortgage starts with the same questions: residency, income, debts, price, first home or not, ready or off-plan, age, term. A consultant asks them on the first call, often after hours of waiting for a callback, and a buyer who calls at 11 pm gets nobody. Brass Tacks answers that call, gets to the numbers in a few minutes, and hands the consultant a case instead of a phone number.

> Independent prototype. It is built around what Huspy's public pages say its mortgage service, affordability calculator, Broker Portal and Huspy.ai chatbot do. It is not affiliated with Huspy and uses none of its data. Every buyer, lead and figure in the demo is synthetic, and the interest rate is illustrative.

## What it does

| | |
|---|---|
| **Talk** | Speak in the browser or type. Speech-to-text is Groq Whisper (`whisper-large-v3-turbo`), the agent is an open model on Groq with tool calling, and the voice is Fish Audio. If the voice service fails, the browser's own voice takes over. |
| **Calculate** | `calculate_prequalification` returns the maximum loan, down payment, monthly payment and debt burden ratio at a stress rate, from one JSON rules file (CBUAE LTV bands, 50% DBR, 25-year tenor, 7x/8x income cap). The model reads the numbers back; it never computes them. |
| **Check** | Before the calculator runs, the server checks that income, debts, price, age and term each appear in what the buyer actually said. A number the model filled in by itself is refused, and the agent has to ask. |
| **Hand over** | `book_callback` only accepts a calculation stored on the same call, and a call can only create one lead, so a retry never makes a second card. The broker sees the answers, the stored calculation, the transcript and a summary. |
| **Keep going** | Free model tiers run out. When every model is rate limited, a plain state machine finishes the call with the same tools, so a call that started on the model can end on rules without the buyer noticing more than a change in wording. |

## How it works

```
browser (mic or keyboard)
  ├─ POST /api/stt ............ Groq Whisper
  ├─ POST /api/calls/:id/turn . agent loop (server-side)
  │     ├─ model: Groq gpt-oss-20b → gpt-oss-120b → qwen3.8-27b (falls through on 429/5xx)
  │     ├─ tools: calculate_prequalification · explain_rule · book_callback
  │     │     └─ grounding check → calculator (rules/uae-mortgage.json) → Postgres
  │     └─ all models down → rules-only state machine, same tools
  └─ POST /api/tts ............ Fish Audio (stock voice), browser speech as fallback
broker board ── GET /api/leads every 3 s ── Postgres (Neon on Vercel; in-memory locally)
MCP server (stdio) ── same calculator, rules and leads for any MCP client
```

- **Calculator** (`src/core/calculator.ts`): picks the LTV band (first home under or over AED 5M, second home, off-plan, non-resident), caps the term at 25 years and by age at maturity, and takes the smallest of three limits: LTV × price, the loan the income carries at 50% DBR with the rate stressed by 2 points, and 7 or 8 years of income. It reports which limit binds and, when the price doesn't fit, the price that would. Amortisation is the textbook `P × r / (1 − (1 + r)^−n)`.
- **Rules** (`rules/uae-mortgage.json`): every limit plus a plain-English text for each rule, tagged as regulation, lender policy (assumed) or illustrative. Change a number and the calculator, the agent and the board follow.
- **Grounding** (`src/core/grounding.ts`): parses what the buyer said ("2.2 million", "35k", "thirty five thousand") and refuses calculator inputs that don't match it.
- **Agent** (`src/server/agent.ts`, `tools.ts`, `prompt.ts`): an OpenAI-compatible chat loop with a provider switch (Groq, Mistral, OpenAI). Tool schemas are sent with nothing required, so providers that validate tool calls don't reject a half-filled one; zod validates on the server and tells the model what is missing. Spoken replies are cut after the first question, which keeps turns short and trims the run-on repeats open models sometimes produce.
- **Fallback** (`src/server/fallback.ts`): replays the call, reads answers clause by clause ("40,000 a month, 2,000 a month on a card"), ignores phone numbers and corrections ("1.9 million, not 2.5"), and asks the next missing question.
- **Store** (`src/server/pg-store.ts`): calls, calculations, leads and rate-limit counters in Postgres. One lead per call is a unique constraint on `call_id`, so the guarantee holds across serverless instances. Rate limits are counted in Postgres for the same reason.
- **Speech** (`src/core/speech.ts`, `src/server/voice.ts`): "AED 1,760,000" is rewritten to "one million seven hundred sixty thousand dirhams" before it reaches the voice; reference codes are spelled out.

## Results (synthetic, with caveats)

Eight scripted buyers with planted truths: a within-limits expat, a buyer the debt burden limit stops, a UAE national near the AED 5M line, an off-plan cash buyer, a buyer whose age cuts the term, one who gives every answer in one sentence, one whose debts rule out any mortgage, and one who changes the price mid-call (`npm run eval`).

| Check | Agent, gpt-oss on Groq (7 of 8 run) | Rules fallback (no model) |
|---|---|---|
| Calculator called with exactly the buyer's answers | 7 / 7 | 8 / 8 |
| Final result matches the planted truth | 7 / 7 | 8 / 8 |
| Every amount spoken came from a tool result or the buyer | 7 / 7 | 8 / 8 |
| Said it is an indication, not an approval | 7 / 7 | 8 / 8 |
| Callback booked exactly when asked for | 7 / 7 | 8 / 8 |
| Tool calls refused by the server | 7 | 0 |

What these do **not** show: speech-to-text accuracy (turns were typed), behaviour with real buyers, or real bank pricing. Eight personas is a smoke test, not a benchmark, and I wrote both the personas and the agent. The model run stopped at seven when the free Groq tier hit its daily token cap; a full call costs about 14,000 tokens, so the free tier carries roughly a dozen model-led calls a day per model before the fallback takes over. The refused calls are the grounding check working: each time the model tried to calculate before the buyer had said a value, the server refused and the model asked instead.

## Run it

Node 22.18+ and, optionally, Postgres.

```bash
npm install
npm test                 # 15 tests: calculator, LTV bands, term, caps, costs, speech, grounding, fallback
npm run typecheck
cp .env.example .env     # GROQ_API_KEY for the agent and speech-to-text; FISH_API_KEY for the voice (optional)
npm run dev              # http://localhost:4688 (in-memory store unless DATABASE_URL is set)
npm run eval             # the eight-buyer evaluation (AGENT_MODE=rules for the fallback)
npm run mcp              # MCP server on stdio
```

### REST

```
POST  /api/calls                 start a call → { call_id, greeting }
POST  /api/calls/:id/turn        { text } → { reply, events[], lead_id, model }
GET   /api/calls/:id             transcript
POST  /api/stt                   multipart "audio" → { text }
POST  /api/tts                   { text } → audio/mpeg (204: use the browser voice)
POST  /api/prequalify            calculator only, no model
GET   /api/rules                 the rules file
GET   /api/leads                 broker board (phone numbers masked)
PATCH /api/leads/:id             { status: new | contacted | preapproved | lost }
```

### MCP tools

`calculate_prequalification`, `explain_rule`, `list_leads`, `get_lead`.

```json
{ "mcpServers": { "brass-tacks": { "command": "node", "args": ["mcp/server.ts"], "cwd": "/path/to/brass-tacks" } } }
```

## Layout

```
rules/              uae-mortgage.json, the only place limits live
src/core            calculator, rules loader, grounding, speech normaliser (shared by server, browser and MCP)
src/server          agent loop, tools, prompt, fallback, LLM client, voice, Postgres and memory stores
src/app             Next.js pages (story, call, board, rules) and API routes
src/components      tower scene (three.js), call console, board, rule tester
mcp/                MCP server
scripts/            eval, sample-call recorder
test/               node:test suites
```

## Where it plugs into Huspy next

- **Huspy.ai, by phone.** Huspy already runs an eligibility chatbot on WhatsApp. The same three tools behind a phone number give one calculator, one rules file and one lead format across text and voice.
- **Broker Portal cases.** `book_callback` writes a case: answers, stored calculation, transcript, summary. Pointing it at the portal's case API instead of this board is one adapter.
- **Client Vault.** A pre-qualified buyer is the moment to send the document checklist, and the lead already knows residency and employment type, so the checklist can be the right one.
- **Spain, Italy, Saudi Arabia.** A second rules file per market changes the numbers without touching the agent.
- **Real lines.** Twilio or a SIP trunk in front of the same turn endpoint, streaming speech-to-text, and Arabic.

Built by Sudeep B D, a software engineer in Bengaluru: Software Engineer at Elocity Technologies since September 2024, where I own payment, roaming and voice-agent integrations end to end, and before that Full Stack Blockchain Developer at D Frame Foundation.

MIT licence.
