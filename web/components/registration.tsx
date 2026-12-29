"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { shortAddress } from "@/lib/format";
import { readRegistration, registrationLink } from "@/lib/registration";
import { captainIndex, isValidName, LIMITS, roleOf, type Team } from "@/lib/tournament";
import { AccountButton } from "./account-button";
import { useTournament } from "./live-tournament";
import { QrCode } from "./qr-code";
import { ScanCode } from "./scan-code";
import { useSigner } from "./signer-provider";
import { TextField } from "./text-field";
import { useCall } from "./use-call";

/**
 * Changes the part after "#". Going through the history API tells Next.js about it, so that the page
 * keeps it when it refreshes. That API doesn't announce the change itself.
 */
function setHash(hash: string) {
  window.history.pushState(null, "", window.location.pathname + hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

function onHashChange(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}

/** One page for both people: the captain fills it in, and the referee opens the captain's version. */
export function Registration() {
  const { tournament } = useTournament();
  const { signer } = useSigner();
  const { send, busy, outcome, reset } = useCall();
  const hash = useSyncExternalStore(
    onHashChange,
    () => window.location.hash,
    () => "",
  );
  const team = readRegistration(hash);
  const role = roleOf(tournament, signer?.address);
  const [typed, setTyped] = useState<Team>();
  const clear = () => setHash("");
  const scan = (label: string) => (
    <ScanCode
      tournamentId={tournament.id}
      label={label}
      onTeam={(scanned) => {
        // Otherwise the last captain's "checked in" would sit under this one's details.
        reset();
        setHash(new URL(registrationLink(window.location.href, scanned)).hash);
      }}
    />
  );
  const change = () => {
    setTyped(team);
    clear();
  };

  const checkedIn = team && tournament.teams[captainIndex(tournament, team.captain)];
  if (checkedIn) {
    return (
      <div className="grid justify-items-start gap-4">
        <h2>{checkedIn.name} is in</h2>
        <p>
          {checkedIn.captainName} is on the list as captain.
          {tournament.state === "Open" &&
            " Don’t play until the organiser starts the tournament, because it can still be called off before that."}
        </p>
        {outcome}
        {tournament.state === "Open" &&
          (role === "referee" ? (
            scan("Scan the next captain’s code")
          ) : (
            <button type="button" className="button" onClick={clear}>
              Register another team
            </button>
          ))}
      </div>
    );
  }

  if (tournament.state !== "Open" || tournament.teams.length >= LIMITS.teams) {
    return (
      <p className="text-lg">
        {tournament.state === "Open"
          ? `All ${LIMITS.teams} places are taken.`
          : "Registration is closed, so no more teams can join."}{" "}
        <Link href={`/t/${tournament.id}`}>See where the prize stands</Link>
      </p>
    );
  }

  if (role === "referee") {
    if (!team) {
      return (
        <div className="grid gap-4">
          <h2>You’re the referee</h2>
          <p>
            Meet each captain in person and scan the QR code on their phone. You’ll see their team here
            before you check them in.
          </p>
          {scan("Scan a captain’s code")}
          <p className="text-muted">
            Your phone’s own camera app works too. It opens this page with their team filled in.
          </p>
          {outcome}
        </div>
      );
    }
    return (
      <div className="grid justify-items-start gap-4">
        <h2>Is this the captain in front of you?</h2>
        <TeamDetails team={team} />
        <p>
          Check that the captain’s phone shows the same account. Any prize this team wins goes there,
          and it can’t be changed later.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="button button-main"
            disabled={!!busy}
            onClick={() =>
              send(
                {
                  method: "check_in",
                  args: {
                    id: tournament.id,
                    team: { name: team.name, captain_name: team.captainName, captain: team.captain },
                  },
                },
                `${team.name} is checked in.`,
              )
            }
          >
            {busy ?? `Check in ${team.name}`}
          </button>
          <button type="button" className="button" onClick={clear}>
            It isn’t them
          </button>
        </div>
        {outcome}
      </div>
    );
  }

  if (team) {
    return (
      <div className="grid gap-8 md:grid-cols-[20rem_1fr]">
        <KeepScreenOn />
        <QrCode
          text={registrationLink(window.location.href, team)}
          label={`Check-in code for ${team.name}`}
        />
        <div className="grid content-start justify-items-start gap-4">
          <h2>Show this to the referee</h2>
          <TeamDetails team={team} />
          <p>
            The referee scans it and checks you in, face to face. This page says so when it’s done.
          </p>
          <p>Turn your screen’s brightness up, so the code is easy to scan.</p>
          <p>
            {signer?.kind === "test"
              ? "Playing every part yourself? Use the button at the top to switch to your test referee, and check them in here."
              : "Are you the referee? Sign in with the account the organiser named, and check them in here."}
          </p>
          <div className="flex flex-wrap gap-3">
            {!signer && <AccountButton label="Sign in as referee" />}
            <button type="button" className="button" onClick={change}>
              Change the details
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!signer) {
    return (
      <div className="grid justify-items-start gap-4">
        <h2>Sign in to begin</h2>
        <p>
          Captains, use the account that should receive the prize if you win. Referees, use the account
          the organiser named.
        </p>
        <AccountButton />
      </div>
    );
  }

  const mine = tournament.teams[captainIndex(tournament, signer.address)];
  if (mine) {
    return (
      <div className="grid gap-3">
        <h2>You’re in, with {mine.name}</h2>
        <p>Don’t play until the organiser starts the tournament. It can still be called off before that.</p>
      </div>
    );
  }
  if (role === "organiser") {
    return (
      <div className="grid justify-items-start gap-3">
        <h2>Send this page to the captains</h2>
        <p>
          Each captain opens it on their phone, enters their team and shows the referee a QR code. As the
          organiser, you can’t be a captain yourself.
        </p>
        <CopyLink />
      </div>
    );
  }
  return <CaptainForm address={signer.address} typed={typed} />;
}

/** A referee can take a while to reach someone, and a phone that locks takes the code with it. */
function KeepScreenOn() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let isShowing = true;
    // Phones drop the lock whenever the page is hidden, and some don't offer one at all.
    async function keepOn() {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      const granted = await navigator.wakeLock.request("screen").catch(() => undefined);
      if (isShowing) lock = granted;
      else void granted?.release();
    }
    void keepOn();
    document.addEventListener("visibilitychange", keepOn);
    return () => {
      isShowing = false;
      document.removeEventListener("visibilitychange", keepOn);
      void lock?.release();
    };
  }, []);
  return null;
}

function CaptainForm({ address, typed }: { address: string; typed?: Team }) {
  const [errors, setErrors] = useState<{ team?: string; captain?: string }>({});

  function check(name: "team" | "captain", value: string): string | undefined {
    if (isValidName(value.trim())) return undefined;
    if (value.trim()) return "That’s too long. Use a shorter name.";
    return name === "team" ? "Enter your team’s name." : "Enter your name.";
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const team = String(form.get("team"));
    const captain = String(form.get("captain"));
    const found = { team: check("team", team), captain: check("captain", captain) };
    setErrors(found);
    if (found.team || found.captain) return;
    const details = { name: team.trim(), captainName: captain.trim(), captain: address };
    setHash(new URL(registrationLink(window.location.href, details)).hash);
  }

  const field = (name: "team" | "captain") => ({
    name,
    error: errors[name],
    onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
      if (event.target.value) setErrors({ ...errors, [name]: check(name, event.target.value) });
    },
  });

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <h2>Your team</h2>
      <TextField {...field("team")} label="Team name" defaultValue={typed?.name} autoComplete="off" />
      <TextField
        {...field("captain")}
        label="Captain’s name"
        defaultValue={typed?.captainName}
        autoComplete="name"
        help="A nickname is fine. Both names go on a public ledger and can never be removed."
      />
      <p>
        If you win, the prize goes to the account you’re signed in with, {shortAddress(address)}.
      </p>
      <button type="submit" className="button button-main justify-self-start">
        Show my check-in code
      </button>
    </form>
  );
}

function TeamDetails({ team }: { team: Team }) {
  return (
    <dl className="grid gap-3">
      <div>
        <dt className="text-muted">Team</dt>
        <dd className="text-xl font-bold">{team.name}</dd>
      </div>
      <div>
        <dt className="text-muted">Captain</dt>
        <dd className="text-xl font-bold">{team.captainName}</dd>
      </div>
      <div>
        <dt className="text-muted">Account</dt>
        <dd className="text-xl font-bold tabular-nums">{shortAddress(team.captain)}</dd>
      </div>
    </dl>
  );
}

export function CopyLink({ path = "" }: { path?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    const page = path ? new URL(path, window.location.href).href : window.location.href;
    await navigator.clipboard.writeText(page);
    setCopied(true);
  }
  return (
    <button type="button" className="button" onClick={copy}>
      <span aria-live="polite">{copied ? "Link copied" : "Copy the captains’ link"}</span>
    </button>
  );
}
