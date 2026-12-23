import type { AudienceSegment, Campaign, DateWindow, EliteTier, EmailDraft } from "@/lib/domain/schemas";
import { calendarFor } from "./calendar";
import type { DeskInput, WhatIf } from "./engine";

/**
 * A desk as a link. The whole state (email, campaign, tried-out record changes) is compressed into the part of the
 * address after "#", which browsers never send to a server, so a shared desk is stored nowhere.
 */
type Shared = Pick<DeskInput, "draft" | "campaign" | "writtenFor" | "whatIf">;

const PREFIX = "#desk=";
const MAX_TEXT = 20_000;

async function through(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

export async function encodeDesk({ draft, campaign, writtenFor, whatIf }: DeskInput): Promise<string> {
  const state: Shared = { draft, campaign, writtenFor, ...(whatIf ? { whatIf } : {}) };
  const packed = await through(new TextEncoder().encode(JSON.stringify(state)), new CompressionStream("deflate-raw"));
  let binary = "";
  for (const b of packed) binary += String.fromCharCode(b);
  return PREFIX + btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const isDate = (v: unknown): v is string => typeof v === "string" && /^20\d\d-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const isText = (v: unknown): v is string => typeof v === "string" && v.length <= MAX_TEXT;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const windowIn = (v: unknown): DateWindow | null => (isRecord(v) && isDate(v.start) && isDate(v.end) && v.start <= v.end ? { start: v.start, end: v.end } : null);

function whatIfIn(v: unknown): WhatIf | undefined {
  if (!isRecord(v)) return undefined;
  const retired = Array.isArray(v.retired) ? v.retired.filter((id): id is string => typeof id === "string") : [];
  const amounts = isRecord(v.amounts) ? Object.fromEntries(Object.entries(v.amounts).filter((e): e is [string, number] => typeof e[1] === "number" && e[1] >= 0 && e[1] < 1e6)) : {};
  const ends: NonNullable<WhatIf["ends"]> = {};
  if (isRecord(v.ends))
    for (const [id, of] of Object.entries(v.ends)) {
      if (!isRecord(of)) continue;
      const kept = (["publish", "booking", "stay"] as const).flatMap((name) => (isDate(of[name]) ? [[name, of[name]] as const] : []));
      if (kept.length) ends[id] = Object.fromEntries(kept);
    }
  return { retired, amounts, ends };
}

/** A shared desk, or null when the link holds none or is damaged. Everything in it is checked: a link is input. */
export async function decodeDesk(hash: string, hotels: ReadonlyArray<{ id: string; brandId: string; region: Campaign["region"] }>): Promise<DeskInput | null> {
  if (!hash.startsWith(PREFIX)) return null;
  try {
    const binary = atob(hash.slice(PREFIX.length).replace(/-/g, "+").replace(/_/g, "/"));
    const state: unknown = JSON.parse(new TextDecoder().decode(await through(Uint8Array.from(binary, (c) => c.charCodeAt(0)), new DecompressionStream("deflate-raw"))));
    if (!isRecord(state) || !isRecord(state.draft) || !isRecord(state.campaign)) return null;
    const { subject, preheader, body } = state.draft;
    const c = state.campaign;
    const hotel = hotels.find((h) => h.id === c.propertyId);
    const [bookingWindow, stayWindow] = [windowIn(c.bookingWindow), windowIn(c.stayWindow)];
    if (!isText(subject) || !isText(preheader) || !isText(body) || !hotel || !bookingWindow || !stayWindow || !isDate(c.sendDate)) return null;
    const draft: EmailDraft = { subject, preheader, body };
    const campaign: Campaign = {
      brandId: hotel.brandId,
      propertyId: hotel.id,
      region: hotel.region,
      audience: isText(c.audience) ? c.audience : "",
      offerIntent: isText(c.offerIntent) ? c.offerIntent : "",
      sendDate: c.sendDate,
      bookingWindow,
      stayWindow,
      ...(segmentIn(c.audienceSegment) ?? {}),
    };
    return { draft, campaign, writtenFor: isDate(state.writtenFor) ? state.writtenFor : campaign.sendDate, calendar: calendarFor(campaign), whatIf: whatIfIn(state.whatIf) };
  } catch {
    return null;
  }
}

function segmentIn(v: unknown): { audienceSegment: AudienceSegment } | null {
  const segment = AUDIENCES.find((a) => isRecord(v) && a.segment.kind === v.kind && a.segment.minTier === v.minTier)?.segment;
  return segment ? { audienceSegment: segment } : null;
}

// Typed against the schema rather than read from it, so the page doesn't load the validator.
const TIERS: Record<EliteTier, true> = { Silver: true, Gold: true, Platinum: true, Titanium: true, Ambassador: true };

export const AUDIENCES: ReadonlyArray<{ id: string; label: string; segment: AudienceSegment }> = [
  { id: "all_guests", label: "All guests", segment: { kind: "all_guests" } },
  { id: "members", label: "Marriott Bonvoy members", segment: { kind: "members" } },
  ...(Object.keys(TIERS) as EliteTier[]).map((minTier) => ({ id: minTier, label: minTier === "Ambassador" ? "Ambassador Elite" : `${minTier} Elite and above`, segment: { kind: "min_tier" as const, minTier } })),
];
