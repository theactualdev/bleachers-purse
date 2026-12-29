"use client";

import { useEffect, useState } from "react";
import { ledgerNow } from "@/lib/ledger-time";

/** The contract's time in seconds, ticking. Starts from the server's clock so the first render matches. */
export function useNow(serverNow: number): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const tick = () => setNow(ledgerNow());
    tick();
    const timer = setInterval(tick, 1_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** A date and time in the reader's own time zone. */
export function LocalTime({ seconds }: { seconds: number }) {
  const [text, setText] = useState(() => format(seconds, "UTC"));
  useEffect(() => setText(format(seconds)), [seconds]);
  return <time dateTime={new Date(seconds * 1000).toISOString()}>{text}</time>;
}

const format = (seconds: number, timeZone?: string) =>
  new Date(seconds * 1000).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  });
