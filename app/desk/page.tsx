import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { TimeDesk } from "@/components/desk/time-desk";
import { deskExamples, deskHotels, firstOpening, turningOpening } from "@/lib/desk/start";

export const metadata: Metadata = { title: "Time desk", description: "On which send dates is every claim in this email true?" };

export default function DeskPage() {
  const { example, input, result } = turningOpening() ?? firstOpening();
  return (
    <div>
      <PageHeader
        title="Time desk"
        description="Each strip shows on which days a claim may go out. The line is the send date: drag it, drag the campaign’s dates, or edit the email."
      />
      <TimeDesk start={{ example, input, result }} examples={deskExamples} hotels={deskHotels} />
    </div>
  );
}
