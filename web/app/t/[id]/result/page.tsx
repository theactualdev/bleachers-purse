import type { Metadata } from "next";
import { LiveTournament } from "@/components/live-tournament";
import { Moves } from "@/components/moves";
import { Pitch } from "@/components/pitch";
import { Result, Status } from "@/components/status";
import { TournamentNav } from "@/components/tournament-nav";
import { getTournament, serverNow } from "@/lib/get-tournament";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Result of ${(await getTournament((await params).id)).name}` };
}

export default async function ResultPage({ params }: Props) {
  const tournament = await getTournament((await params).id);
  return (
    <LiveTournament initial={tournament} serverNow={serverNow()} every={5}>
      <div className="grid gap-12">
        <div className="grid gap-2">
          <h1>Result of {tournament.name}</h1>
          <TournamentNav id={tournament.id} />
        </div>
        <div className="grid items-start gap-10 lg:grid-cols-[1fr_2fr]">
          <div className="grid gap-8">
            <Result />
            <Status />
            <Moves page="result" />
          </div>
          <Pitch />
        </div>
      </div>
    </LiveTournament>
  );
}
