import type { Metadata } from "next";
import { NewTournament } from "@/components/new-tournament";

export const metadata: Metadata = {
  title: "Lock a prize",
  description: "Lock a tournament’s prize money before anyone plays.",
};

export default function NewPage() {
  return (
    <div className="grid gap-10">
      <div className="grid gap-3">
        <h1>Lock a prize</h1>
        <p className="text-lg">
          The money leaves your account now and waits in the contract. You can cancel until you start the
          tournament. After that you can’t cancel and take it back.
        </p>
      </div>
      <NewTournament />
    </div>
  );
}
