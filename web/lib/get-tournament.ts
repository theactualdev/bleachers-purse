import { notFound } from "next/navigation";
import { cache } from "react";
import { ledgerNow } from "./ledger-time";
import { readTournament } from "./purse";

/** The tournament in a page's address, read once per request, or the "not found" page. */
export const getTournament = cache(async (id: string) => {
  if (!/^[1-9]\d{0,8}$/.test(id)) notFound();
  return (await readTournament(Number(id))) ?? notFound();
});

/** For the first render. After that, the page uses the reader's own clock. */
export const serverNow = ledgerNow;
