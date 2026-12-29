import type { Metadata } from "next";
import { LiveTournament } from "@/components/live-tournament";
import { Standing } from "@/components/standing";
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
      <div className="grid gap-4 sm:gap-8">
        <div className="grid gap-2">
          <h1>Result of {tournament.name}</h1>
          <TournamentNav id={tournament.id} />
        </div>
        <Standing page="result" />
      </div>
    </LiveTournament>
  );
}
