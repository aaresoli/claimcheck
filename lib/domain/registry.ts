import { brands } from "@/data/brands";
import { features } from "@/data/features";
import { owners, DEFAULT_OWNER_BY_CLAIM_TYPE } from "@/data/owners";
import { properties } from "@/data/properties";
import { sources } from "@/data/sources";
import type { Brand, BrandId, ClaimType, Feature, Owner, Property, Source } from "./schemas";

/** Read-only, typed access to the static data in /data. */
export interface Registry {
  brands: Brand[];
  properties: Property[];
  owners: Owner[];
  features: Feature[];
  sources: Source[];
}

export const staticRegistry: Registry = { brands, properties, owners, features, sources };

export function getBrand(id: BrandId, reg: Registry = staticRegistry): Brand {
  const b = reg.brands.find((x) => x.id === id);
  if (!b) throw new Error(`Unknown brand ${id}`);
  return b;
}

export function getProperty(id: string, reg: Registry = staticRegistry): Property {
  const p = reg.properties.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown property ${id}`);
  return p;
}

export function findProperty(id: string, reg: Registry = staticRegistry): Property | undefined {
  return reg.properties.find((x) => x.id === id);
}

export function getOwner(id: string, reg: Registry = staticRegistry): Owner {
  const o = reg.owners.find((x) => x.id === id);
  if (!o) throw new Error(`Unknown owner ${id}`);
  return o;
}

export function defaultOwnerFor(claimType: ClaimType): string {
  return DEFAULT_OWNER_BY_CLAIM_TYPE[claimType];
}

export function getSource(id: string, reg: Registry = staticRegistry): Source | undefined {
  return reg.sources.find((s) => s.id === id);
}
