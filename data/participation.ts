import type { CampaignParticipation } from "@/lib/domain/schemas";

/**
 * Campaign participation (inventory INV-OPTINS, sponsor feedback F13): which hotels opted into which enterprise
 * campaign. A hotel with no "opted_in" record is not participating. SAMPLE data.
 */
const GROUNDED = "Opt-in model used for enterprise hotel promotions (each hotel enrolls or declines before launch); participation decisions invented.";

export const participation: CampaignParticipation[] = [
  {
    id: "OPT-DOUBLEUP-WRV",
    campaignId: "CMP-WINTER-DOUBLE-UP",
    propertyId: "w-riverton",
    status: "opted_in",
    decidedByRole: "Regional / Property Marketing",
    decidedOn: "2026-10-28",
    note: "Opted in to lift January–February weekend demand.",
    inventoryId: "INV-OPTINS",
    groundedIn: GROUNDED,
  },
  {
    id: "OPT-DOUBLEUP-CYR",
    campaignId: "CMP-WINTER-DOUBLE-UP",
    propertyId: "courtyard-riverton-downtown",
    status: "declined",
    decidedByRole: "Owner's Sales & Marketing Manager (franchisee)",
    decidedOn: "2026-10-30",
    note: "Owner declined: January is already close to capacity with group business.",
    inventoryId: "INV-OPTINS",
    groundedIn: GROUNDED,
  },
];
