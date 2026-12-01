import "server-only";
import raw from "./data/climate-profiles.json";
import type { ClimateProfile, Dataset } from "@/lib/types";

const dataset = raw as unknown as Dataset;

if (dataset.meta.fixture && process.env.NODE_ENV === "production" && process.env.ALLOW_FIXTURES !== "true") {
  throw new Error("Refusing to serve development fixture data in production");
}

const byId = new Map(dataset.cities.map((c) => [c.id, c]));

export function getDataset(): Dataset {
  return dataset;
}

export function getProfile(id: string): ClimateProfile {
  const p = byId.get(id);
  if (!p) throw new Error(`Unknown city ${id}`);
  return p;
}
