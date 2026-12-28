"use client";

import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { readTournament } from "@/lib/purse";
import type { Tournament } from "@/lib/tournament";

interface Live {
  tournament: Tournament;
  /** The server's clock when it rendered the page, in seconds. */
  serverNow: number;
  reload(): Promise<void>;
}

const Context = createContext<Live | undefined>(undefined);

/** The tournament this page is about, kept up to date. */
export function useTournament(): Live {
  const value = use(Context);
  if (!value) throw new Error("useTournament needs a LiveTournament above it");
  return value;
}

/** Reads the tournament again, on pages that are about one. */
export function useReload(): () => Promise<void> {
  const live = use(Context);
  return live ? live.reload : async () => {};
}

/**
 * Keeps reading the tournament from the browser while the page is being looked at. If a read fails,
 * the page keeps what it has: a captain with no signal still needs their QR code.
 */
export function LiveTournament({
  initial,
  serverNow,
  every = 10,
  children,
}: {
  initial: Tournament;
  serverNow: number;
  /** Seconds between reads. */
  every?: number;
  children: ReactNode;
}) {
  const [tournament, setTournament] = useState(initial);
  const reads = useRef({ started: 0, shown: 0 });
  const { id } = initial;

  const reload = useCallback(async () => {
    const read = ++reads.current.started;
    const next = await readTournament(id).catch(() => undefined);
    // Answers can arrive out of order, and an old one mustn't replace a newer one.
    if (next && read > reads.current.shown) {
      reads.current.shown = read;
      setTournament(next);
    }
  }, [id]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, every * 1000);
    return () => clearInterval(timer);
  }, [reload, every]);

  return <Context value={{ tournament, serverNow, reload }}>{children}</Context>;
}
