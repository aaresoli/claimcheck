import { formatDate, formatWindow } from "@/lib/dates";
import type { Campaign } from "@/lib/domain/schemas";
import { properties } from "@/data/properties";
import { BrandChip } from "@/components/badges";

export function CampaignSummary({ campaign }: { campaign: Campaign }) {
  const p = properties.find((x) => x.id === campaign.propertyId);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-soft">
      <BrandChip brandId={campaign.brandId} short />
      <span className="font-medium text-ink">{p?.name}</span>
      {p && <span className="capitalize">{p.operatingModel}</span>}
      <span>Region {campaign.region}</span>
      <span>Send {formatDate(campaign.sendDate)}</span>
      <span>Booking {formatWindow(campaign.bookingWindow)}</span>
      <span>Stay {formatWindow(campaign.stayWindow)}</span>
    </div>
  );
}
