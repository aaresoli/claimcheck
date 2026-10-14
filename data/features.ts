import type { Feature } from "@/lib/domain/schemas";

/**
 * Feature lexicon: amenities and perks a hotel, offer or loyalty program can provide, with the phrases that refer
 * to them in email copy. Shared by the property fact sheets, offers, loyalty perks and the claim extractor.
 * Written before the test corpus (anti-overfitting): synonyms are generic hospitality vocabulary.
 */
export const features: Feature[] = [
  // Amenities
  { id: "rooftop_pool", label: "Pool", kind: "amenity", synonyms: ["rooftop pool", "swimming pool", "heated pool", "pool deck", "indoor pool", "outdoor pool", "pool"] },
  { id: "spa", label: "Spa", kind: "amenity", synonyms: ["spa treatments", "spa treatment", "massage", "spa"] },
  { id: "valet", label: "Valet parking", kind: "amenity", synonyms: ["valet parking", "valet"] },
  { id: "self_parking", label: "Self-parking", kind: "amenity", synonyms: ["self-parking", "self parking", "on-site parking", "garage parking", "parking"] },
  { id: "fitness_center", label: "Fitness center", kind: "amenity", synonyms: ["fitness center", "fitness centre", "fitness studio", "workout room", "gym"] },
  { id: "bar_lounge", label: "Bar / lounge", kind: "amenity", synonyms: ["rooftop bar", "lobby bar", "cocktail bar", "cocktail lounge", "lounge", "bar"] },
  { id: "restaurant", label: "Restaurant", kind: "amenity", synonyms: ["restaurant", "bistro", "dining room"] },
  { id: "meeting_space", label: "Meeting space", kind: "amenity", synonyms: ["meeting space", "meeting rooms", "meeting room", "event space", "boardroom"] },
  { id: "wifi", label: "Wi-Fi", kind: "amenity", synonyms: ["wi-fi", "wifi", "wireless internet", "internet access", "high-speed internet", "high speed internet", "broadband", "internet"] },
  { id: "pet_friendly", label: "Pet-friendly", kind: "amenity", synonyms: ["pet-friendly", "pet friendly", "pets welcome", "dog-friendly", "dog friendly", "dogs welcome"] },
  { id: "airport_shuttle", label: "Airport shuttle / car service", kind: "amenity", synonyms: ["airport shuttle", "airport transfers", "airport transfer", "shuttle service", "shuttle", "car service", "private car", "town car", "chauffeur service", "chauffeur", "airport pickup", "airport pick-up", "airport ride", "airport car"] },
  { id: "ev_charging", label: "EV charging", kind: "amenity", synonyms: ["ev charging", "electric vehicle charging", "ev chargers", "ev charger"] },
  { id: "room_service", label: "Room service", kind: "amenity", synonyms: ["room service", "in-room dining"] },
  { id: "hot_tub", label: "Hot tub", kind: "amenity", synonyms: ["hot tubs", "hot tub", "jacuzzis", "jacuzzi", "whirlpools", "whirlpool", "spa tub", "plunge pool"] },
  { id: "sauna", label: "Sauna", kind: "amenity", synonyms: ["saunas", "sauna"] },
  { id: "steam_room", label: "Steam room", kind: "amenity", synonyms: ["steam rooms", "steam room", "steam bath", "hammam"] },
  { id: "kids_club", label: "Kids club", kind: "amenity", synonyms: ["kids club", "kids' club", "children's club"] },
  // Perks
  { id: "breakfast", label: "Breakfast", kind: "perk", synonyms: ["breakfast for two", "daily breakfast", "breakfast buffet", "breakfast"] },
  { id: "late_checkout", label: "Late checkout", kind: "perk", synonyms: ["late checkout", "late check-out", "later checkout"] },
  { id: "early_checkin", label: "Early check-in", kind: "perk", synonyms: ["early check-in", "early checkin"] },
  { id: "welcome_drink", label: "Welcome cocktail", kind: "perk", synonyms: ["welcome cocktails", "welcome cocktail", "welcome drinks", "welcome drink", "signature cocktail", "drinks on arrival", "drink on arrival", "cocktails on arrival", "cocktail on arrival", "arrival drink", "arrival cocktail"] },
  { id: "room_upgrade", label: "Room upgrade", kind: "perk", synonyms: ["room upgrade", "suite upgrade", "complimentary upgrade"] },
  { id: "dining_credit", label: "Dining credit", kind: "perk", synonyms: ["dining credit", "food and beverage credit", "f&b credit"] },
  { id: "spa_credit", label: "Spa credit", kind: "perk", synonyms: ["spa credit"] },
  { id: "cabana", label: "Cabana", kind: "perk", synonyms: ["cabana", "daybed"] },
  { id: "bottle_service", label: "Bottle service", kind: "perk", synonyms: ["bottle service"] },
  { id: "champagne", label: "Champagne", kind: "perk", synonyms: ["champagne", "prosecco", "sparkling wine", "bubbly"] },
  { id: "live_dj", label: "Live DJ sets", kind: "perk", synonyms: ["live dj sets", "live dj", "dj sets", "dj"] },
];

export const featureById = new Map(features.map((f) => [f.id, f]));
