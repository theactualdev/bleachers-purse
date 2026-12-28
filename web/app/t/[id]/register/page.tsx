import type { Metadata } from "next";
import { LiveTournament } from "@/components/live-tournament";
import { Registration } from "@/components/registration";
import { Teams } from "@/components/teams";
import { TournamentNav } from "@/components/tournament-nav";
import { getTournament, serverNow } from "@/lib/get-tournament";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Register for ${(await getTournament((await params).id)).name}` };
}

export default async function RegisterPage({ params }: Props) {
  const tournament = await getTournament((await params).id);
  return (
    <LiveTournament initial={tournament} serverNow={serverNow()} every={5}>
      <div className="grid gap-12">
        <div className="grid gap-2">
          <h1>Register for {tournament.name}</h1>
          <TournamentNav id={tournament.id} />
        </div>
        <Registration />
        <Teams />
      </div>
    </LiveTournament>
  );
}
