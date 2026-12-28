import type { Metadata } from "next";
import Link from "next/link";
import { EXAMPLES } from "@/lib/config";

export const metadata: Metadata = { title: "Nothing here" };

export default function NotFound() {
  return (
    <div className="grid justify-items-start gap-6">
      <h1>That ball’s gone over the fence</h1>
      <p>
        There’s no page or tournament at this address. If someone sent you the link, ask them to check
        the number at the end.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href="/new" className="button button-main">
          Lock a prize
        </Link>
        <Link href={`/t/${EXAMPLES.locked}`} className="button">
          See an example
        </Link>
      </div>
    </div>
  );
}
