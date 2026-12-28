"use client";

import { useRouter } from "next/navigation";
import { startTransition } from "react";

export default function TournamentError({ reset }: { reset: () => void }) {
  const router = useRouter();
  const tryAgain = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <div className="grid justify-items-start gap-6">
      <h1>Stellar isn’t answering</h1>
      <p>
        This page reads the tournament straight from Stellar’s test network, and it didn’t reply. The
        prize isn’t affected.
      </p>
      <button type="button" className="button button-main" onClick={tryAgain}>
        Try again
      </button>
    </div>
  );
}
