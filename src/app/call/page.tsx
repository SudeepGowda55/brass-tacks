import { CallConsole } from "@/components/call/CallConsole";
import { Crane } from "@/components/site/Crane";
import { pageMeta } from "@/lib/site";

export const metadata = pageMeta(
  "/call",
  "Call Noor",
  "Talk to Noor, a voice agent that asks the UAE mortgage pre-qualification questions, runs an exact calculator under the Central Bank rules and books a consultant callback.",
);

export default function CallPage() {
  return (
    <main className="page wrap">
      <header className="page-head">
        <Crane text="Call Noor." className="page-title" />
        <p className="sec-copy">Speak or type. Noor asks one question at a time, calls the calculator when it has all nine answers, and books a consultant if you want one. Speech-to-text is Deepgram Nova-3, the agent is an open model on Groq with three tools, and the voice is Fish Audio. The interest rate is the one Huspy's own calculator shows, read live from huspy.com, and every result is checked against Huspy's affordability calculator.</p>
      </header>
      <CallConsole />
    </main>
  );
}
