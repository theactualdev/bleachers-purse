"use client";

import type { ReactNode } from "react";
import { describeDuration } from "@/lib/format";
import { isBleachersLink } from "@/lib/new-tournament";
import { LocalTime } from "./clock";
import { useTournament } from "./live-tournament";
import { AddressLink } from "./teams";

/** The terms the organiser fixed when locking the prize. */
export function Facts() {
  const { link, organiser, referee, resultDue, objectionSecs } = useTournament().tournament;
  return (
    <section aria-labelledby="terms" className="grid content-start gap-4">
      <h2 id="terms">Fixed terms</h2>
      <dl className="grid gap-4">
        <Fact name="Result due">
          <LocalTime seconds={resultDue} />
        </Fact>
        <Fact name="Time to object">{describeDuration(objectionSecs)} after a result is posted</Fact>
        <Fact name="Referee">
          <AddressLink address={referee} />
        </Fact>
        <Fact name="Organiser">
          <AddressLink address={organiser} />
        </Fact>
        {link && (
          <Fact name="Fixtures and scores">
            {isBleachersLink(link) ? (
              <a className="tap" href={link} target="_blank" rel="noreferrer">
                On Bleachers
              </a>
            ) : (
              link
            )}
          </Fact>
        )}
      </dl>
    </section>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted">{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}
