import type { Brand } from "@/lib/domain/schemas";
import { courtyard } from "./courtyard";
import { wHotels } from "./w-hotels";

/**
 * Registered brand packs (sponsor feedback F15). Adding a brand = a new pack file + one line here, plus its properties
 * and sources in /data — no change under /lib, /app or /components. See docs/ADD_A_BRAND.md.
 */
export const brandPacks: Brand[] = [wHotels, courtyard];
