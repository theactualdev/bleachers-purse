import type { Metadata } from "next";
import { Facts } from "@/components/facts";
import { LiveTournament } from "@/components/live-tournament";
import { Standing } from "@/components/standing";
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
      <div className="grid gap-4 sm:gap-8">
        <div className="grid gap-2">
          <p className="text-muted">Prize money for amateur football, locked before anyone plays.</p>
          <h1>{tournament.name}</h1>
          <TournamentNav id={tournament.id} />
        </div>
        <Standing page="prize" />
        <div className="mt-10 grid gap-12 lg:grid-cols-[2fr_1fr]">
          <Teams />
          <Facts />
        </div>
      </div>
    </LiveTournament>
  );
}
