import { distanceKm } from './geo';
import { SAMPLE_SERVICES } from './sampleData';
import type { BusStop, LatLng } from './types';

const SERVICES_URL = 'https://data.busrouter.sg/v1/services.json';
const ROUTES_URL = 'https://data.busrouter.sg/v1/routes.json';

/** How far we are willing to walk to a boarding stop, or from an alighting one. */
export const MAX_WALK_KM = 0.8;
/** Candidate stops considered at each end of the trip. */
const MAX_END_STOPS = 6;
/** Journeys returned to the UI. */
const MAX_RESULTS = 5;

export interface ServiceInfo {
  no: string;
  /** e.g. "Ang Mo Kio Int ⇄ Shenton Way Ter". */
  name: string;
  /** One ordered stop-code sequence per direction. */
  routes: string[][];
}

export interface BusNetwork {
  services: Map<string, ServiceInfo>;
  /** Stop code -> every (service, direction, position) that calls there. */
  byStop: Map<string, { no: string; dir: number; idx: number }[]>;
}

/** One bus leg: board this service at one stop, ride to another. */
export interface RideSegment {
  service: string;
  dir: number;
  board: string;
  alight: string;
  /** Stops travelled (board to alight inclusive is stopCount + 1). */
  stopCount: number;
  /** Distance along the route, summed stop to stop. */
  km: number;
  /** Stop codes from board to alight inclusive. */
  path: string[];
}

export interface RouteCandidate {
  rides: RideSegment[];
  /** Straight-line km from the trip origin to the first boarding stop. */
  walkToBoardKm: number;
  /** Straight-line km from the final alighting stop to the destination. */
  walkFromAlightKm: number;
  /** Straight-line km walked between the two buses, usually ~0. */
  transferWalkKm: number;
}

type RawServices = Record<string, { name?: string; routes?: string[][] }>;

function parseServices(raw: unknown): BusNetwork {
  const services = new Map<string, ServiceInfo>();
  const byStop = new Map<string, { no: string; dir: number; idx: number }[]>();

  for (const [no, entry] of Object.entries((raw ?? {}) as RawServices)) {
    const routes = Array.isArray(entry?.routes) ? entry.routes.filter(Array.isArray) : [];
    if (routes.length === 0) continue;
    services.set(no, { no, name: entry.name ?? no, routes });
    routes.forEach((seq, dir) => {
      seq.forEach((code, idx) => {
        let list = byStop.get(code);
        if (!list) byStop.set(code, (list = []));
        list.push({ no, dir, idx });
      });
    });
  }

  if (services.size === 0) throw new Error('no services in response');
  return { services, byStop };
}

export async function fetchNetwork(): Promise<{ value: BusNetwork; fromSample: boolean }> {
  try {
    const res = await fetch(SERVICES_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { value: parseServices(await res.json()), fromSample: false };
  } catch {
    return { value: parseServices(SAMPLE_SERVICES), fromSample: true };
  }
}

/** Encoded road geometry per service, keyed by service number then direction. */
export async function fetchRouteShapes(): Promise<Map<string, string[]>> {
  try {
    const res = await fetch(ROUTES_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = (await res.json()) as Record<string, string[]>;
    return new Map(Object.entries(raw));
  } catch {
    return new Map();
  }
}

// --- searching -------------------------------------------------------------

/** Stops within walking range of a point, nearest first. */
export function stopsNear(
  point: LatLng,
  stops: Map<string, BusStop>,
  maxKm = MAX_WALK_KM,
  limit = MAX_END_STOPS,
): { stop: BusStop; km: number }[] {
  const out: { stop: BusStop; km: number }[] = [];
  for (const stop of stops.values()) {
    // Cheap bounding-box reject before the trig; the full list is 5,208 stops.
    if (Math.abs(stop.lat - point.lat) > 0.01 || Math.abs(stop.lng - point.lng) > 0.01) continue;
    const km = distanceKm(point, stop);
    if (km <= maxKm) out.push({ stop, km });
  }
  out.sort((a, b) => a.km - b.km);
  return out.slice(0, limit);
}

function segmentKm(path: string[], stops: Map<string, BusStop>): number {
  let km = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = stops.get(path[i]);
    const b = stops.get(path[i + 1]);
    if (a && b) km += distanceKm(a, b);
  }
  return km;
}

function makeSegment(
  net: BusNetwork,
  stops: Map<string, BusStop>,
  no: string,
  dir: number,
  from: number,
  to: number,
): RideSegment {
  const path = net.services.get(no)!.routes[dir].slice(from, to + 1);
  return {
    service: no,
    dir,
    board: path[0],
    alight: path[path.length - 1],
    stopCount: to - from,
    km: segmentKm(path, stops),
    path,
  };
}

interface Reach {
  no: string;
  dir: number;
  /** Index of the origin/destination stop on the route. */
  anchor: number;
  /** Index of the reached stop on the route. */
  at: number;
  /** Walking km at the trip end that this reach starts or finishes with. */
  walkKm: number;
}

/** Every stop reachable by riding one bus onward from any of `from`. */
function reachForward(net: BusNetwork, from: { stop: BusStop; km: number }[]): Map<string, Reach> {
  const best = new Map<string, Reach>();
  for (const origin of from) {
    for (const ref of net.byStop.get(origin.stop.code) ?? []) {
      const seq = net.services.get(ref.no)!.routes[ref.dir];
      for (let k = ref.idx + 1; k < seq.length; k++) {
        const seen = best.get(seq[k]);
        const hops = k - ref.idx;
        if (!seen || hops < seen.at - seen.anchor) {
          best.set(seq[k], { no: ref.no, dir: ref.dir, anchor: ref.idx, at: k, walkKm: origin.km });
        }
      }
    }
  }
  return best;
}

/** Every stop from which one bus reaches any of `to`. */
function reachBackward(net: BusNetwork, to: { stop: BusStop; km: number }[]): Map<string, Reach> {
  const best = new Map<string, Reach>();
  for (const dest of to) {
    for (const ref of net.byStop.get(dest.stop.code) ?? []) {
      const seq = net.services.get(ref.no)!.routes[ref.dir];
      for (let k = 0; k < ref.idx; k++) {
        const seen = best.get(seq[k]);
        const hops = ref.idx - k;
        if (!seen || hops < seen.anchor - seen.at) {
          best.set(seq[k], { no: ref.no, dir: ref.dir, anchor: ref.idx, at: k, walkKm: dest.km });
        }
      }
    }
  }
  return best;
}

/**
 * Direct and one-transfer journeys between two sets of end stops, ranked by a
 * rough cost so the caller only has to fetch live arrivals for a few of them.
 *
 * Two buses is the ceiling on purpose: three-leg journeys are rarely what
 * anyone actually does, and each extra leg multiplies the estimate's error.
 */
export function planRoutes(
  net: BusNetwork,
  stops: Map<string, BusStop>,
  from: { stop: BusStop; km: number }[],
  to: { stop: BusStop; km: number }[],
): RouteCandidate[] {
  const forward = reachForward(net, from);
  const out: RouteCandidate[] = [];
  const seen = new Set<string>();

  // Direct: a destination stop that is already downstream of an origin stop.
  for (const dest of to) {
    const hit = forward.get(dest.stop.code);
    if (!hit) continue;
    const ride = makeSegment(net, stops, hit.no, hit.dir, hit.anchor, hit.at);
    const key = `1:${ride.service}:${ride.board}:${ride.alight}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      rides: [ride],
      walkToBoardKm: hit.walkKm,
      walkFromAlightKm: dest.km,
      transferWalkKm: 0,
    });
  }

  // One transfer: a stop that is both downstream of the origin and upstream of
  // the destination. The intersection is small, so this stays fast.
  const backward = reachBackward(net, to);
  for (const [code, out1] of forward) {
    const in2 = backward.get(code);
    if (!in2 || out1.no === in2.no) continue;
    const ride1 = makeSegment(net, stops, out1.no, out1.dir, out1.anchor, out1.at);
    const ride2 = makeSegment(net, stops, in2.no, in2.dir, in2.at, in2.anchor);
    const key = `2:${ride1.service}:${ride1.board}:${code}:${ride2.service}:${ride2.alight}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      rides: [ride1, ride2],
      walkToBoardKm: out1.walkKm,
      walkFromAlightKm: in2.walkKm,
      transferWalkKm: 0,
    });
  }

  // Rank before the caller spends network requests: distance plus a stiff
  // penalty per stop and per transfer, which tracks real journey time better
  // than distance alone.
  const cost = (c: RouteCandidate) =>
    c.rides.reduce((sum, r) => sum + r.km + r.stopCount * 0.35, 0) +
    (c.walkToBoardKm + c.walkFromAlightKm) * 6 +
    (c.rides.length - 1) * 4;

  return out.sort((a, b) => cost(a) - cost(b)).slice(0, MAX_RESULTS);
}
