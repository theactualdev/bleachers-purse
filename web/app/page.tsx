import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LiveTournament } from "@/components/live-tournament";
import { Stage } from "@/components/standing";
import { EXAMPLES, transactionUrl } from "@/lib/config";
import { serverNow } from "@/lib/get-tournament";
import { readTournament } from "@/lib/purse";

export default function Home() {
  return (
    <div className="grid gap-16">
      <div className="grid items-start gap-12 lg:grid-cols-2">
        <div className="grid gap-5">
          <h1>Prize money, locked before anyone plays</h1>
          <p className="text-lg">
            The organiser puts the prize in a public contract. Once the tournament starts, they can’t
            cancel and take it back. The contract pays the winners.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/new" className="button button-main">
              Try it with test money
            </Link>
            <Link href={`/t/${EXAMPLES.paid}`} className="button">
              See a prize that was paid
            </Link>
          </div>
          <p className="text-muted">This runs on Stellar’s test network. No real money.</p>
        </div>
        <Suspense fallback={<p className="text-muted min-h-96">Reading an example from Stellar…</p>}>
          <Example />
        </Suspense>
      </div>

      <div className="grid gap-12 lg:grid-cols-2">
        <section aria-labelledby="how" className="grid content-start gap-3">
          <h2 id="how">How it goes on the day</h2>
          <p>
            The referee meets each captain and checks them in by scanning a code on their phone. When
            everyone is in, the organiser starts the tournament. The list closes, and only teams on it
            can win.
          </p>
          <p>
            After the matches, the referee posts who won. When both finalists’ captains sign, the
            contract pays them at once. If someone objects, the referee makes a final ruling.
          </p>
        </section>
        <section aria-labelledby="refused" className="grid content-start gap-3">
          <h2 id="refused">What if the organiser changes their mind?</h2>
          <p>
            We tried it. In a test run, the organiser asked for the prize back after the start, and the
            contract refused.
          </p>
          <p>
            <a
              className="tap"
              href={transactionUrl(EXAMPLES.refusedCancel)}
              target="_blank"
              rel="noreferrer"
            >
              See the refusal on the public ledger
            </a>
          </p>
        </section>
      </div>
    </div>
  );
}

/** A real tournament, read as the page is opened. The page still makes sense if Stellar doesn't answer. */
async function Example() {
  await connection();
  const tournament = await readTournament(EXAMPLES.locked).catch(() => undefined);
  if (!tournament) {
    return (
      <p>
        Stellar’s test network didn’t answer, so there’s no example to show right now. The prizes on it
        aren’t affected.
      </p>
    );
  }
  return (
    <LiveTournament initial={tournament} serverNow={serverNow()}>
      <section aria-labelledby="example" className="grid gap-3">
        <h2 id="example">
          Example: <Link href={`/t/${tournament.id}`}>{tournament.name}</Link>
        </h2>
        <Stage />
      </section>
    </LiveTournament>
  );
}
