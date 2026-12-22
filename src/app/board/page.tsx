import { Board } from "@/components/board/Board";
import { Crane } from "@/components/site/Crane";
import { pageMeta } from "@/lib/site";

export const metadata = pageMeta(
  "/board",
  "Broker lead board",
  "Leads booked by the Brass Tacks voice agent: every answer, the stored calculation, the transcript and a summary for the mortgage consultant. Drag cards between columns.",
);

export default function BoardPage() {
  return (
    <main className="page wrap wide">
      <header className="page-head">
        <Crane text="Broker board." className="page-title" />
        <p className="sec-copy">Every card is a buyer Noor pre-qualified, with the calculation exactly as the buyer heard it. Cards from live calls appear here within a few seconds. Drag them between columns or open one for the full case. Every card comes from a call made on this site, including my own demo calls; none are seeded. Phone numbers are masked because this board is public.</p>
      </header>
      <Board />
    </main>
  );
}
