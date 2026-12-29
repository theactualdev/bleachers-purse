import type { Metadata, Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AccountButton } from "@/components/account-button";
import { SignerProvider } from "@/components/signer-provider";
import { contractUrl, EXAMPLES } from "@/lib/config";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://bleachers-purse.vercel.app"),
  title: { default: "Bleachers Purse", template: "%s | Bleachers Purse" },
  description:
    "Tournament prize money, locked before anyone plays. The winners are paid by fixed rules the organiser can’t change.",
};

export const viewport: Viewport = { themeColor: "#0b4a36" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col">
        <SignerProvider>
          <a href="#main" className="button sr-only focus:not-sr-only focus:absolute focus:m-2">
            Skip to the page
          </a>
          <header className="page flex items-center justify-between gap-4 py-3">
            <Link href="/" className="tap font-display text-2xl font-black whitespace-nowrap no-underline">
              Bleachers Purse
            </Link>
            <div className="flex items-center gap-6">
              <Link href="/new" className="tap max-sm:hidden">
                Lock a prize
              </Link>
              <AccountButton />
            </div>
          </header>

          <main id="main" className="page grow pt-2 pb-24 sm:pt-6">
            {children}
          </main>

          <footer className="bg-pitch text-chalk">
            <div className="page grid gap-8 py-12 md:grid-cols-[2fr_1fr]">
              <div className="grid content-start gap-3">
                <h2>Who can touch the prize</h2>
                <p>
                  Before the start, the organiser can call the tournament off and take the prize back.
                  After it, the prize can only go to two registered teams. The one exception is a
                  tournament with no result by its due date, and even then any captain can stop the
                  refund.
                </p>
                <p>
                  The rules are a contract on the Stellar network. It has no owner and can’t be changed,
                  not even by the people who made this site.
                </p>
              </div>
              <ul className="grid content-start gap-1">
                <li>
                  <Link className="tap" href="/new">
                    Lock a prize
                  </Link>
                </li>
                <li>
                  <Link className="tap" href={`/t/${EXAMPLES.locked}`}>
                    A prize that’s locked
                  </Link>
                </li>
                <li>
                  <Link className="tap" href={`/t/${EXAMPLES.paid}`}>
                    A prize that’s been paid
                  </Link>
                </li>
                <li>
                  <a className="tap" href={contractUrl} target="_blank" rel="noreferrer">
                    The contract on the public ledger
                  </a>
                </li>
                <li className="text-chalk-muted mt-3">
                  This runs on Stellar’s test network. Test XLM has no value.
                </li>
              </ul>
            </div>
          </footer>
        </SignerProvider>
      </body>
    </html>
  );
}
