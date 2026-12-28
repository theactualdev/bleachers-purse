import { redirect } from "next/navigation";
import { EXAMPLES } from "@/lib/config";

/** A real tournament explains this better than a page about it would. */
export default function Home() {
  redirect(`/t/${EXAMPLES.locked}`);
}
