"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PrequalInput } from "@/core/calculator";
import type { StoredResult } from "@/server/types";
import { toSpeech } from "@/core/speech";
import { Slab } from "@/components/site/Slab";
import { aed, residencyLabel, verdictLabel } from "@/lib/format";
import { useVoice } from "./useVoice";

type Phase = "idle" | "starting" | "listening" | "transcribing" | "thinking" | "speaking";
type ToolEvent = { name: string; args: unknown; result: Record<string, unknown>; ok: boolean };
type Entry = { id: number; role: "user" | "assistant" | "tool"; text?: string; event?: ToolEvent; model?: string; ms?: number };

const SUGGESTIONS = [
  "I'm an expat living in Dubai, salaried.",
  "I earn 35,000 a month and pay 3,000 for my car.",
  "It's a 2.2 million apartment, my first home, and it's ready.",
  "I'm 34, and 25 years is fine.",
  "Yes, please book a call.",
];

const FLOORS = 16;

let seq = 0;

export function CallConsole() {
  const [callId, setCallId] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState("");
  const [voiceOn, setVoiceOn] = useState(true);
  const [handsFree, setHandsFree] = useState(true);
  const [calc, setCalc] = useState<{ input: PrequalInput; result: StoredResult & { calc_id: string } } | null>(null);
  const [lead, setLead] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [demoVoice, setDemoVoice] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const callRef = useRef<string | null>(null);
  const turnFor = useRef<string | null>(null);
  const state = useRef({ voiceOn, handsFree });
  state.current = { voiceOn, handsFree };

  const push = (e: Omit<Entry, "id">) => setEntries((xs) => [...xs, { ...e, id: ++seq }]);

  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" }); }, [entries, phase]);

  const speak = useCallback(async (reply: string) => {
    if (!state.current.voiceOn) return;
    setPhase("speaking");
    const viaBrowser = () => new Promise<void>((resolve) => {
      if (!("speechSynthesis" in window)) return resolve();
      const u = new SpeechSynthesisUtterance(toSpeech(reply));
      u.lang = "en-GB"; u.rate = 1.02;
      u.onend = () => resolve(); u.onerror = () => resolve();
      speechSynthesis.speak(u);
    });
    try {
      const res = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: reply }) });
      if (res.status !== 200) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      await new Promise<void>((resolve) => {
        const a = (audio.current ??= new Audio());
        a.src = url;
        a.onended = () => resolve(); a.onerror = () => resolve();
        a.play().catch(() => resolve());
      });
      URL.revokeObjectURL(url);
    } catch {
      await viaBrowser();
    }
  }, []);

  const voice = useVoice((blob) => void hear(blob));

  const listen = useCallback(async () => {
    if (!callRef.current) return;
    const ok = await voice.start();
    setPhase(ok ? "listening" : "idle");
  }, [voice]);

  const send = useCallback(async (utterance: string) => {
    const id = callRef.current;
    // One turn at a time per call: the server saves the whole conversation, so two at once would lose one.
    if (!id || !utterance.trim() || turnFor.current === id) return;
    turnFor.current = id;
    push({ role: "user", text: utterance.trim() });
    setPhase("thinking");
    setNotice(null);
    try {
      const res = await fetch(`/api/calls/${id}/turn`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: utterance }) });
      const data = await res.json();
      turnFor.current = null;
      if (!res.ok) { setNotice(data.error ?? "Something went wrong."); setPhase("idle"); return; }
      for (const ev of data.events as ToolEvent[]) {
        push({ role: "tool", event: ev });
        if (ev.name === "calculate_prequalification" && ev.ok) setCalc({ input: ev.args as PrequalInput, result: ev.result as unknown as StoredResult & { calc_id: string } });
        if (ev.name === "book_callback" && ev.ok) setLead(String(ev.result.lead_id));
      }
      push({ role: "assistant", text: data.reply, model: data.model, ms: data.llm_ms });
      await speak(data.reply);
      setPhase("idle");
      if (state.current.handsFree && state.current.voiceOn && !data.lead_id) void listen();
    } catch {
      turnFor.current = null;
      setNotice("Network error. Try again.");
      setPhase("idle");
    }
  }, [speak, listen]);

  const hear = useCallback(async (blob: Blob) => {
    setPhase("transcribing");
    const form = new FormData();
    form.append("audio", blob, "speech.webm");
    try {
      const res = await fetch("/api/stt", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok || !data.text) { setNotice(data.error ?? "I didn't catch that. Try again or type."); setPhase("idle"); return; }
      await send(data.text);
    } catch {
      setNotice("Speech-to-text failed. You can type instead.");
      setPhase("idle");
    }
  }, [send]);

  const startCall = useCallback(async (withMic: boolean) => {
    setPhase("starting");
    setEntries([]); setCalc(null); setLead(null); setNotice(null);
    try {
      const res = await fetch("/api/calls", { method: "POST" });
      const data = await res.json();
      if (!res.ok) { setNotice(data.error ?? "Could not start a call."); setPhase("idle"); return; }
      callRef.current = data.call_id;
      setCallId(data.call_id);
      setHandsFree(withMic);
      state.current.handsFree = withMic;
      push({ role: "assistant", text: data.greeting });
      await speak(data.greeting);
      setPhase("idle");
      if (withMic) void listen();
    } catch {
      setNotice("Could not start a call. Try again.");
      setPhase("idle");
    }
  }, [speak, listen]);

  const endCall = () => {
    voice.stop();
    audio.current?.pause();
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    callRef.current = null;
    setCallId(null);
    setPhase("idle");
  };

  // Hooks for the recorded demo: start a call without a microphone, and play an audio file aloud while it goes
  // through exactly the same speech-to-text path as the microphone.
  useEffect(() => {
    (window as unknown as { __bt?: object }).__bt = {
      start: () => startCall(false),
      sendAudio: async (url: string) => {
        const blob = await (await fetch(url)).blob();
        setPhase("listening");
        setDemoVoice(true);
        await new Promise<void>((resolve) => {
          const a = new Audio(URL.createObjectURL(blob));
          a.onended = () => resolve(); a.onerror = () => resolve();
          a.play().catch(() => resolve());
        });
        setDemoVoice(false);
        await hear(blob);
      },
      say: (t: string) => send(t),
    };
  }, [hear, send, startCall]);

  const busy = phase === "thinking" || phase === "transcribing" || phase === "starting";
  const r = calc?.result;
  const goldN = r ? Math.round((1 - r.ltv_percent / 100) * FLOORS) : 0;
  const glassN = r ? Math.round((r.max_loan / calc!.input.property_price) * FLOORS) : 0;

  return (
    <div className="call">
      <section className="phone plate" aria-label="Call controls">
        <div className="phone-top">
          <span className={`dot ${callId ? "live" : ""}`} />
          <span className="mono small">{callId ? `on call · ${callId.slice(5)}` : "not connected"}</span>
        </div>
        <div className={`orb ${phase} ${demoVoice ? "clip" : ""}`} style={{ ["--lvl" as string]: voice.level }}>
          <div className="orb-bars" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ ["--k" as string]: Math.abs(4 - i) }} />)}</div>
          <span className="orb-label">{{ idle: callId ? "Your turn" : "Ready", starting: "Connecting", listening: "Listening", transcribing: "Hearing you", thinking: "Noor is thinking", speaking: "Noor is speaking" }[phase]}</span>
        </div>
        {!callId ? (
          <div className="phone-actions">
            <Slab variant="gold" onClick={() => void startCall(true)} disabled={busy}>Start voice call</Slab>
            <Slab variant="ghost" onClick={() => void startCall(false)} disabled={busy}>Type instead</Slab>
          </div>
        ) : (
          <div className="phone-actions">
            {phase === "listening"
              ? <Slab variant="gold" onClick={voice.stop}>Done speaking</Slab>
              : <Slab variant="gold" onClick={() => void listen()} disabled={busy || phase === "speaking"}>Tap to speak</Slab>}
            <Slab variant="ghost" onClick={endCall}>End call</Slab>
          </div>
        )}
        <form className="typer" onSubmit={(e) => { e.preventDefault(); const t = text; setText(""); void send(t); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={callId ? "Type your answer…" : "Start a call first"} disabled={!callId || busy} aria-label="Type your answer" maxLength={600} />
          <button className="slab" type="submit" disabled={!callId || busy || !text.trim()}>Send</button>
        </form>
        <div className="toggles">
          <label><input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} /> Noor speaks aloud</label>
          <label><input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} /> Hands-free (listen after each reply)</label>
        </div>
        {callId && (
          <div className="chips" aria-label="Sample answers">
            <span className="mono small">Sample answers, tap to send:</span>
            {SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => void send(s)} disabled={busy}>{s}</button>)}
          </div>
        )}
        {(notice || voice.error) && <p className="notice" role="status">{notice ?? voice.error}</p>}
        <p className="fine">This is a demo: nobody will actually call you back, and no lead is sent to Huspy. The board is public, so use a made-up number.</p>
      </section>

      <section className="log plate" aria-label="Transcript" aria-live="polite">
        <div className="log-top"><strong>Transcript</strong><span className="mono small">speech → Deepgram → agent + tools → voice</span></div>
        <div className="log-body" ref={log} data-lenis-prevent>
          {!entries.length && <p className="empty">Start a call. Noor will greet you and ask the first question.</p>}
          {entries.map((e) =>
            e.role === "tool" ? (
              <details key={e.id} className={`ev ${e.event!.ok ? "ok" : "err"}`}>
                <summary><span className="mono">{e.event!.name}</span> <span className="tag">{e.event!.ok ? (e.event!.result.calc_id ?? e.event!.result.lead_id ?? "ok") as string : "refused"}</span></summary>
                <pre className="mono">{JSON.stringify({ args: e.event!.args, result: e.event!.result }, null, 2)}</pre>
              </details>
            ) : (
              <div key={e.id} className={`msg ${e.role}`}>
                <span className="who mono">{e.role === "user" ? "You" : "Noor"}</span>
                <p>{e.text}</p>
                {e.model && <span className="meta mono">{e.model}{e.ms ? ` · ${e.ms} ms` : ""}</span>}
              </div>
            ),
          )}
          {busy && <div className="msg assistant typing"><span className="who mono">Noor</span><p><i /><i /><i /></p></div>}
        </div>
      </section>

      <section className="case plate" aria-label="Case file">
        <div className="log-top"><strong>Case file</strong>{r && <span className="mono small">{r.calc_id}</span>}</div>
        {!r ? (
          <p className="empty">The calculation appears here the moment Noor calls the calculator. Every number Noor says comes from this panel.</p>
        ) : (
          <>
            <div className="case-tower" aria-label={`Tower: ${goldN} gold floors of down payment, ${glassN} glass floors of loan`}>
              {Array.from({ length: FLOORS }, (_, i) => {
                const k = i < goldN ? "gold" : i < goldN + glassN ? "glass" : "coral";
                return <i key={`${r.calc_id}-${i}`} className={k} style={{ ["--i" as string]: i }} />;
              }).reverse()}
            </div>
            <div className={`case-verdict ${r.verdict}`}>{verdictLabel(r.verdict)}</div>
            <dl className="case-grid">
              <div><dt>Max loan</dt><dd>{aed(r.max_loan)}</dd></div>
              <div><dt>Down payment</dt><dd>{aed(r.down_payment)}</dd></div>
              <div><dt>Monthly ({r.rate_percent}%, {r.rate_label})</dt><dd>{aed(r.monthly_payment)}</dd></div>
              <div><dt>DBR at {r.stress_rate_percent}%</dt><dd className={r.dbr_ok ? "" : "bad"}>{r.dbr_percent}%</dd></div>
              <div><dt>LTV</dt><dd>{r.ltv_percent}%</dd></div>
              <div><dt>Term</dt><dd>{r.term_years} yrs</dd></div>
              {r.verdict === "needs_larger_down_payment" && <div className="wide"><dt>Price that fits</dt><dd>{aed(r.affordable_price)}</dd></div>}
              <div className="wide"><dt>Cash needed (incl. DLD 4% + registration)</dt><dd>{aed(r.upfront_costs.total_cash_needed)}</dd></div>
            </dl>
            <div className="dbr-gauge" aria-label={`Debt burden ${r.dbr_if_full_ltv_percent}% at full LTV against a 50% limit`}>
              <div className="dbr-fill" style={{ width: `${Math.min(100, r.dbr_if_full_ltv_percent)}%` }} />
              <div className="dbr-limit" style={{ left: "50%" }}><span>50% limit</span></div>
              <span className="dbr-lab mono">DBR if borrowing the full {r.ltv_percent}%: {r.dbr_if_full_ltv_percent}%</span>
            </div>
            {r.huspy_check && (
              <div className="huspy-check">
                <span className="tag gold">Live · huspy.com</span>
                <p>Huspy&apos;s own affordability calculator, asked for the same buyer: <b className="mono">{aed(r.huspy_check.loan_amount)}</b> maximum loan (ours, with the LTV cap and the stress test: <b className="mono">{aed(r.max_loan)}</b>).</p>
              </div>
            )}
            {!!r.huspy_projects?.length && (
              <div className="huspy-projects">
                <span className="mono small">Huspy off-plan projects at or under this price (50% down), live:</span>
                <ul>{r.huspy_projects.map((p) => <li key={p.url}><a href={p.url} target="_blank" rel="noreferrer">{p.name}</a> <span>{p.area} · from {aed(p.min_price)}, {aed(p.down_payment)} down{p.handover ? ` · handover ${p.handover}` : ""}</span></li>)}</ul>
              </div>
            )}
            <ul className="answers">
              <li><span>Residency</span><b>{residencyLabel(calc!.input.residency)}</b></li>
              <li><span>Income</span><b>{aed(calc!.input.monthly_income)}/mo</b></li>
              <li><span>Debts</span><b>{aed(calc!.input.monthly_debts)}/mo</b></li>
              <li><span>Price</span><b>{aed(calc!.input.property_price)}</b></li>
              <li><span>Home</span><b>{calc!.input.is_first_home ? "First" : "Second+"} · {calc!.input.is_off_plan ? "off-plan" : "ready"}</b></li>
              <li><span>Age / term asked</span><b>{calc!.input.age} / {calc!.input.term_years} yrs</b></li>
            </ul>
            <ul className="notes">{r.notes.map((n, i) => <li key={i}><span className="tag">{n.rule_id}</span> {n.text}</li>)}</ul>
          </>
        )}
        {lead && (
          <div className="booked">
            <span className="tag ink">Lead booked</span> <b className="mono">{lead}</b>
            <span className="small">Demo booking: nobody will call.</span>
            <Slab href="/board" variant="gold">Open the broker board →</Slab>
          </div>
        )}
      </section>
    </div>
  );
}
