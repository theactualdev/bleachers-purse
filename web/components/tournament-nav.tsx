"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const TOURNAMENT_PAGES = {
  prize: { path: "", label: "The prize" },
  register: { path: "/register", label: "Register a team" },
  result: { path: "/result", label: "Result" },
} as const;

export type TournamentPage = keyof typeof TOURNAMENT_PAGES;

export function TournamentNav({ id }: { id: number }) {
  const current = usePathname();
  return (
    <nav aria-label="Tournament" className="flex flex-wrap gap-x-6">
      {Object.values(TOURNAMENT_PAGES).map(({ path, label }) => {
        const href = `/t/${id}${path}`;
        return (
          <Link
            key={path}
            href={href}
            className="tap aria-[current=page]:font-bold aria-[current=page]:no-underline"
            aria-current={current === href ? "page" : undefined}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
