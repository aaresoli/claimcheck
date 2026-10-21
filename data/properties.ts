import type { AmenityFact, Property } from "@/lib/domain/schemas";
import { CITY, EU_SAMPLE_CITY } from "./config";

/** What the sample properties are modeled on (F4). */
const GROUNDED =
  "Fictional hotel; amenity mix, mandatory-fee model and operating model follow the brand's public positioning (W: managed lifestyle hotel with pool, bar, spa, valet and a destination fee; Courtyard: franchised select-service hotel).";

const a = (featureId: string, available: boolean, complimentary: boolean, detail: string): AmenityFact => ({
  featureId,
  available,
  complimentary,
  detail,
});

const wAmenities: AmenityFact[] = [
  a("rooftop_pool", true, true, "WET Deck-style heated rooftop pool, open year-round to hotel guests."),
  a("bar_lounge", true, false, "Lobby lounge and bar with DJ programming; drinks charged."),
  a("spa", true, false, "Full-service spa; treatments charged separately."),
  a("valet", true, false, "Valet parking, $55 per night (not included in the room rate)."),
  a("self_parking", false, false, "No self-parking on site; valet only."),
  a("fitness_center", true, true, "24-hour fitness studio."),
  a("restaurant", true, false, "Signature restaurant serving breakfast and dinner; charged."),
  a("breakfast", true, false, "Breakfast is available for purchase; it is not included in standard rates."),
  a("meeting_space", true, false, "Event and meeting space bookable through the sales team."),
  a("wifi", true, true, "Complimentary Wi-Fi throughout the hotel."),
  a("pet_friendly", true, false, "Pets welcome; one-time pet fee applies."),
  a("room_service", true, false, "In-room dining available 24 hours; charged."),
  a("airport_shuttle", false, false, "No airport shuttle."),
  a("ev_charging", false, false, "No EV charging on site."),
  a("kids_club", false, false, "No kids club."),
];

const courtyardAmenities: AmenityFact[] = [
  a("fitness_center", true, true, "24-hour fitness center."),
  a("restaurant", true, false, "The Bistro serves breakfast and evening dining with beer and wine; charged."),
  a("breakfast", true, false, "Breakfast is available for purchase at The Bistro; it is not included in standard rates."),
  a("meeting_space", true, false, "Three meeting rooms for up to 60 guests."),
  a("wifi", true, true, "Complimentary Wi-Fi throughout the hotel."),
  a("self_parking", true, false, "Self-parking garage, $18 per night."),
  a("ev_charging", true, false, "Four EV charging stations in the garage; charged by usage."),
  a("rooftop_pool", false, false, "No pool on property."),
  a("spa", false, false, "No spa on property."),
  a("valet", false, false, "No valet service."),
  a("bar_lounge", false, false, "No separate bar or lounge; The Bistro serves beer and wine in the evening."),
  a("room_service", false, false, "No room service."),
  a("pet_friendly", false, false, "Pets are not permitted (service animals welcome)."),
  a("airport_shuttle", false, false, "No airport shuttle."),
  a("kids_club", false, false, "No kids club."),
];

const lisbonAmenities: AmenityFact[] = [
  a("fitness_center", true, true, "Fitness center open 6:00–23:00."),
  a("restaurant", true, false, "The Bistro serves breakfast and evening dining; charged."),
  a("breakfast", true, false, "Breakfast buffet available for purchase; not included in standard rates."),
  a("meeting_space", true, false, "Two meeting rooms."),
  a("wifi", true, true, "Complimentary Wi-Fi throughout the hotel."),
  a("self_parking", true, false, "Underground parking, €15 per night."),
  a("rooftop_pool", false, false, "No pool on property."),
  a("spa", false, false, "No spa on property."),
  a("valet", false, false, "No valet service."),
  a("bar_lounge", false, false, "No separate bar or lounge."),
  a("airport_shuttle", false, false, "No airport shuttle."),
  a("kids_club", false, false, "No kids club."),
];

export const properties: Property[] = [
  {
    id: "w-riverton",
    brandId: "w-hotels",
    name: `W ${CITY}`,
    city: CITY,
    region: "US",
    currency: "USD",
    addressLine: `100 Harbor Street, ${CITY} (fictional)`,
    amenities: wAmenities,
    mandatoryFee: { name: "destination fee", amount: 35, currency: "USD", per: "night" },
    status: "open",
    operatingModel: "managed",
    sampleNote: "Fictional property in a fictional city. All facts are sample data.",
    inventoryId: "INV-FACTS",
    groundedIn: GROUNDED,
  },
  {
    id: "courtyard-riverton-downtown",
    brandId: "courtyard",
    name: `Courtyard ${CITY} Downtown`,
    city: CITY,
    region: "US",
    currency: "USD",
    addressLine: `250 Market Avenue, ${CITY} (fictional)`,
    amenities: courtyardAmenities,
    mandatoryFee: null,
    status: "open",
    operatingModel: "franchised",
    sampleNote: "Fictional property in a fictional city. All facts are sample data.",
    inventoryId: "INV-FACTS",
    groundedIn: GROUNDED,
  },
  {
    id: "courtyard-lisbon-sample",
    brandId: "courtyard",
    name: `Courtyard ${EU_SAMPLE_CITY} Sample`,
    city: EU_SAMPLE_CITY,
    region: "EU",
    currency: "EUR",
    addressLine: `12 Rua Exemplo, ${EU_SAMPLE_CITY} (fictional)`,
    amenities: lisbonAmenities,
    mandatoryFee: null,
    status: "open",
    operatingModel: "franchised",
    sampleNote: "Fictional EU variant that exists only to exercise region-specific (EU) legal rules.",
    inventoryId: "INV-FACTS",
    groundedIn: GROUNDED,
  },
];
