import type { SolarDay } from "./solar";

export type Continent = "Africa" | "Asia" | "Europe" | "North America" | "South America" | "Oceania";

/** Curated answer city (private: server and scripts only). */
export interface AnswerCity {
  id: string;
  name: string;
  country: string;
  countryCode: string;
  region: string;
  continent: Continent;
  lat: number;
  lon: number;
  timeZone: string;
  /** Standard (non-DST) UTC offset in minutes for the solar reference year. */
  stdOffsetMinutes: number;
  coastal: boolean;
}

export interface ClimateProfile extends AnswerCity {
  /** Elevation (m) Open-Meteo used for downscaling at these coordinates. */
  elevationM: number;
  /** ERA5 grid-cell centre returned by the API. */
  gridLat: number;
  gridLon: number;
  tempC: number[];
  windKmh: number[];
  solar: SolarDay[];
  coverage: {
    tempValidYears: number[];
    windValidYears: number[];
    excludedMonthYears: number;
    rejectedDailyValues: number;
  };
}

export interface DatasetMeta {
  datasetVersion: string;
  label: string;
  generatedAt: string;
  retrievedAt: string;
  baseline: { start: string; end: string };
  source: {
    provider: string;
    endpoint: string;
    model: string;
    variables: Record<string, string>;
    units: Record<string, string>;
    localDayPolicy: string;
    elevationPolicy: string;
    license: string;
  };
  solar: {
    algorithm: string;
    zenithDeg: number;
    referenceYear: number;
    dayOfMonth: number;
    timeBasis: string;
  };
  chartDomainC: [number, number];
  fixture: boolean;
}

export interface Dataset {
  meta: DatasetMeta;
  cities: ClimateProfile[];
}

/** Visible clues served before a guess. Contains nothing that names or locates the city. */
export interface RoundClues {
  tempC: number[];
  windKmh: number[];
  solar: SolarDay[];
  chartDomainC: [number, number];
}

export interface RevealPayload {
  city: { name: string; region: string; country: string; lat: number; lon: number; elevationM: number };
  guess: { lat: number; lon: number } | null;
  skipped: boolean;
  distanceKm: number | null;
  points: number;
  explanation: string[];
}

export type GameStatus = "active" | "revealed" | "complete";

export interface PublicRound {
  roundId: string;
  number: number;
  clues: RoundClues;
  reveal: RevealPayload | null;
}

export interface PublicGame {
  gameId: string;
  status: GameStatus;
  totalRounds: number;
  totalScore: number;
  expiresAt: string;
  current: PublicRound;
  /** Rounds already revealed, in order (includes current once revealed). */
  history: { number: number; clues: RoundClues; reveal: RevealPayload }[];
  dataset: { label: string; version: string; fixture: boolean };
}
