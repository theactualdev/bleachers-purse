import type { Metadata } from "next";
import { Facts } from "@/components/facts";
import { LiveTournament } from "@/components/live-tournament";
import { Moves } from "@/components/moves";
import { Pitch } from "@/components/pitch";
import { Status } from "@/components/status";
import { Teams } from "@/components/teams";
import { TournamentNav } from "@/components/tournament-nav";
import { getTournament, serverNow } from "@/lib/get-tournament";
import { formatXlm } from "@/lib/tournament";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { name, amount } = await getTournament((await params).id);
  return {
    title: name,
    description: `The ${formatXlm(amount)} XLM prize for ${name}, held by a contract on Stellar.`,
  };
}

export default async function PrizePage({ params }: Props) {
  const tournament = await getTournament((await params).id);
  return (
    <LiveTournament initial={tournament} serverNow={serverNow()}>
      <div className="grid gap-12">
        <div className="grid gap-2">
          <h1>{tournament.name}</h1>
          <TournamentNav id={tournament.id} />
        </div>
        <div className="grid items-start gap-10 lg:grid-cols-[1fr_2fr]">
          <div className="grid gap-8">
            <Status />
            <Moves page="prize" />
          </div>
          <Pitch />
        </div>
        <div className="grid gap-12 lg:grid-cols-[2fr_1fr]">
          <Teams />
          <Facts />
        </div>
      </div>
    </LiveTournament>
  );
}
