import { distanceKm, nearest } from './geo';
import { SAMPLE_STOPS, sampleArrivals, sampleForecast, sampleRainfall } from './sampleData';
import type { Arrival, BusStop, Forecast, RainNow, RainReading, ServiceArrivals } from './types';

const STOPS_URL = 'https://data.busrouter.sg/v1/stops.json';
const ARRIVALS_URL = 'https://arrivelah2.busrouter.sg/';
const RAINFALL_URL = 'https://api-open.data.gov.sg/v2/real-time/api/rainfall';
const FORECAST_URL = 'https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast';

/** Stations further than this from the stop are ignored for "rain nearby". */
export const RAIN_RADIUS_KM = 5;

const TIMEOUT_MS = 10_000;

/** A result that records whether it came from the network or the bundled sample. */
export interface Sourced<T> {
  value: T;
  fromSample: boolean;
  /** Set when the network attempt failed and the sample was used instead. */
  error?: string;
}

async function getJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function describe(err: unknown): string {
  if (err instanceof Error && err.name === 'AbortError') return 'request timed out';
  return err instanceof Error ? err.message : String(err);
}

/** Fetch and parse, falling back to the bundled sample if anything goes wrong. */
async function withFallback<T>(
  url: string,
  parse: (raw: unknown) => T,
  sample: () => unknown,
): Promise<Sourced<T>> {
  try {
    return { value: parse(await getJson(url)), fromSample: false };
  } catch (err) {
    return { value: parse(sample()), fromSample: true, error: describe(err) };
  }
}

// --- bus stops -------------------------------------------------------------

type RawStops = Record<string, [number, number, string, string]>;

function parseStops(raw: unknown): Map<string, BusStop> {
  const map = new Map<string, BusStop>();
  const rows = (raw ?? {}) as RawStops;
  for (const [code, row] of Object.entries(rows)) {
    if (!Array.isArray(row) || row.length < 4) continue;
    const [lng, lat, name, road] = row;
    map.set(code, { code, lng, lat, name, road });
  }
  if (map.size === 0) throw new Error('no stops in response');
  return map;
}

export function fetchStops(): Promise<Sourced<Map<string, BusStop>>> {
  return withFallback(STOPS_URL, parseStops, () => SAMPLE_STOPS);
}

// --- arrivals --------------------------------------------------------------

interface RawLeg {
  time?: string;
  duration_ms?: number;
  load?: string;
  feature?: string;
  type?: string;
}

function parseLeg(leg: RawLeg | null | undefined): Arrival | null {
  if (!leg || typeof leg.time !== 'string') return null;
  const ms =
    typeof leg.duration_ms === 'number'
      ? leg.duration_ms
      : new Date(leg.time).getTime() - Date.now();
  if (!Number.isFinite(ms)) return null;
  return {
    etaSeconds: Math.round(ms / 1000),
    time: leg.time,
    load: leg.load ?? '',
    feature: leg.feature ?? '',
    type: leg.type ?? '',
  };
}

interface RawService {
  no?: string | number;
  operator?: string;
  next?: RawLeg;
  subsequent?: RawLeg;
}

function parseArrivals(raw: unknown): ServiceArrivals[] {
  const services = (raw as { services?: unknown })?.services;
  if (!Array.isArray(services)) throw new Error('unexpected arrivals response');
  return (services as RawService[])
    .map((s) => ({
      no: String(s.no ?? '?'),
      operator: String(s.operator ?? ''),
      next: parseLeg(s.next),
      subsequent: parseLeg(s.subsequent),
    }))
    .sort((a, b) => {
      const av = a.next?.etaSeconds ?? Infinity;
      const bv = b.next?.etaSeconds ?? Infinity;
      if (av !== bv) return av - bv;
      return a.no.localeCompare(b.no, undefined, { numeric: true });
    });
}

export function fetchArrivals(stopCode: string): Promise<Sourced<ServiceArrivals[]>> {
  const url = `${ARRIVALS_URL}?id=${encodeURIComponent(stopCode)}`;
  return withFallback(url, parseArrivals, sampleArrivals);
}

/** The soonest bus you could still board (ignores ones that have already left). */
export function soonestBoardable(
  services: ServiceArrivals[],
): { service: string; etaSeconds: number } | null {
  let best: { service: string; etaSeconds: number } | null = null;
  for (const s of services) {
    for (const leg of [s.next, s.subsequent]) {
      if (!leg || leg.etaSeconds < 0) continue;
      if (!best || leg.etaSeconds < best.etaSeconds) {
        best = { service: s.no, etaSeconds: leg.etaSeconds };
      }
      break;
    }
  }
  return best;
}

// --- rainfall --------------------------------------------------------------

interface RawStation {
  id?: string;
  name?: string;
  location?: { latitude?: number; longitude?: number };
}

interface RawReading {
  timestamp?: string;
  data?: { stationId?: string; value?: number }[];
}

function parseRainfall(raw: unknown, at: { lat: number; lng: number }): RainNow {
  const data = (raw as { data?: { stations?: RawStation[]; readings?: RawReading[] } })?.data;
  const stations = data?.stations;
  const reading = data?.readings?.[0];
  if (!Array.isArray(stations) || !reading || !Array.isArray(reading.data)) {
    throw new Error('unexpected rainfall response');
  }

  const byId = new Map(stations.map((s) => [s.id, s]));
  const points: RainReading[] = [];
  for (const r of reading.data) {
    const station = byId.get(r.stationId);
    const lat = station?.location?.latitude;
    const lng = station?.location?.longitude;
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;
    points.push({
      stationId: String(r.stationId),
      stationName: station?.name ?? String(r.stationId),
      value: typeof r.value === 'number' ? r.value : 0,
      distanceKm: distanceKm(at, { lat, lng }),
    });
  }
  if (points.length === 0) throw new Error('no rainfall readings');

  points.sort((a, b) => a.distanceKm - b.distanceKm);
  return {
    timestamp: reading.timestamp ?? new Date().toISOString(),
    nearest: points[0],
    wetNearby: points.filter((p) => p.distanceKm <= RAIN_RADIUS_KM && p.value > 0),
    radiusKm: RAIN_RADIUS_KM,
  };
}

export function fetchRainfall(at: { lat: number; lng: number }): Promise<Sourced<RainNow>> {
  return withFallback(RAINFALL_URL, (raw) => parseRainfall(raw, at), sampleRainfall);
}

/** Worst 5-minute reading near the stop - what the recommendation reacts to. */
export function rainMmNearby(rain: RainNow): number {
  const near = [rain.nearest, ...rain.wetNearby].filter(
    (r): r is RainReading => !!r && r.distanceKm <= rain.radiusKm,
  );
  return near.reduce((max, r) => Math.max(max, r.value), 0);
}

// --- two-hour forecast -----------------------------------------------------

interface RawArea {
  name?: string;
  label_location?: { latitude?: number; longitude?: number };
}

interface RawForecastItem {
  valid_period?: { start?: string; end?: string; text?: string };
  forecasts?: { area?: string; forecast?: string }[];
}

function parseForecast(raw: unknown, at: { lat: number; lng: number }): Forecast {
  const data = (raw as { data?: { area_metadata?: RawArea[]; items?: RawForecastItem[] } })?.data;
  const areas = data?.area_metadata;
  const item = data?.items?.[0];
  if (!Array.isArray(areas) || !item || !Array.isArray(item.forecasts)) {
    throw new Error('unexpected forecast response');
  }

  const located = areas
    .map((a) => ({
      name: a.name ?? '',
      lat: a.label_location?.latitude,
      lng: a.label_location?.longitude,
    }))
    .filter((a): a is { name: string; lat: number; lng: number } =>
      typeof a.lat === 'number' && typeof a.lng === 'number');

  const closest = nearest(at, located);
  if (!closest) throw new Error('no forecast areas');

  const match = item.forecasts.find((f) => f.area === closest.name);
  return {
    area: closest.name,
    text: match?.forecast ?? 'Unknown',
    distanceKm: closest.distanceKm,
    validStart: item.valid_period?.start ?? '',
    validEnd: item.valid_period?.end ?? '',
    validText: item.valid_period?.text ?? '',
  };
}

export function fetchForecast(at: { lat: number; lng: number }): Promise<Sourced<Forecast>> {
  return withFallback(FORECAST_URL, (raw) => parseForecast(raw, at), sampleForecast);
}
