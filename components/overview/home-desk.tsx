"use client";

import { useRouter } from "next/navigation";
import { TimeDesk, type DeskExample, type DeskHotel, type DeskStart } from "@/components/desk/time-desk";

/** The time desk on the front page; its last button carries the email, as edited, to the full desk. */
export function HomeDesk(props: { start: DeskStart; examples: DeskExample[]; hotels: DeskHotel[] }) {
  const router = useRouter();
  return <TimeDesk {...props} onOpenFull={(hash) => router.push(`/desk${hash}`)} />;
}
