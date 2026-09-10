import type { RouteCandidate } from './network';
import type { ServiceArrivals } from './types';

/**
 * Timing model.
 *
 * There is no public API for how long a Singapore bus ride actually takes, so
 * the ride is estimated from the distance along the route plus a dwell charge
 * per intermediate stop. Only the wait for the *first* bus comes from live
 * data; everything after it is an estimate, and the UI says so.
 */

/** Comfortable walking pace, metres per second. */
export const WALK_SPEED_MPS = 1.3;
/** Straight-line distance underestimates walking; real streets bend. */
export const WALK_DETOUR = 1.35;
/** Bus speed between stops, excluding time spent at them. */
export const BUS_CRUISE_KMH = 27;
/** Seconds lost at each intermediate stop, door to door. */
export const BUS_DWELL_S = 25;
/** Assumed wait for a connecting bus, with no headway data to do better. */
export const TRANSFER_WAIT_S = 360;
/** Minimum time to get between bays at an interchange. */
export const TRANSFER_WALK_S = 60;
/** Fallback wait when no live arrival is usable - roughly half a headway. */
export const NOMINAL_WAIT_S = 420;

export function walkSeconds(km: number): number {
  return Math.round((km * 1000 * WALK_DETOUR) / WALK_SPEED_MPS);
}

export function rideSeconds(km: number, stopCount: number): number {
  return Math.round((km / BUS_CRUISE_KMH) * 3600 + Math.max(0, stopCount - 1) * BUS_DWELL_S);
}

export interface TimedJourney {
  candidate: RouteCandidate;
  /** Walk from where you are to the boarding stop. */
  walkToBoardS: number;
  /** Wait at the boarding stop. Live when `live` is true, else a guess. */
  waitS: number;
  /** Live ETA of the very next bus on this service, reachable or not. */
  firstBusEtaS: number | null;
  /** Live ETA of the bus this plan actually catches. Null when none is. */
  boardEtaS: number | null;
  /** Every bus leg added up. */
  rideS: number;
  /** Connecting wait plus the walk between bays; 0 for a direct bus. */
  transferS: number;
  /** Walk from the last stop to the destination. */
  walkFromAlightS: number;
  /** Door to door, starting now. */
  totalS: number;
  /** How long you are out in the open: both walks plus the wait at the stop. */
  exposedS: number;
  arriveAt: Date;
  /** True when the first leg's wait came from live arrivals. */
  live: boolean;
  /** Set when you cannot reach the boarding stop before that bus leaves. */
  missedFirstBus: boolean;
}

/**
 * Attach times to a route. `arrivals` is the live board-stop feed; when it is
 * missing or has nothing usable, the wait falls back to half a nominal
 * headway so the journey still costs something sensible.
 */
export function timeJourney(
  candidate: RouteCandidate,
  arrivals: ServiceArrivals[] | undefined,
  now: Date = new Date(),
): TimedJourney {
  const walkToBoardS = walkSeconds(candidate.walkToBoardKm);
  const walkFromAlightS = walkSeconds(candidate.walkFromAlightKm);
  const rideS = candidate.rides.reduce((sum, r) => sum + rideSeconds(r.km, r.stopCount), 0);
  const transferS =
    candidate.rides.length > 1
      ? TRANSFER_WAIT_S + Math.max(TRANSFER_WALK_S, walkSeconds(candidate.transferWalkKm))
      : 0;

  const wanted = candidate.rides[0].service;
  const legs = (arrivals ?? [])
    .filter((s) => s.no === wanted)
    .flatMap((s) => [s.next, s.subsequent])
    .filter((a): a is NonNullable<typeof a> => !!a && a.etaSeconds >= 0)
    .map((a) => a.etaSeconds)
    .sort((a, b) => a - b);

  // You can only board a bus you can physically reach in time.
  const reachable = legs.filter((eta) => eta >= walkToBoardS);
  const live = legs.length > 0;
  const firstBusEtaS = legs.length > 0 ? legs[0] : null;
  const boardEta = reachable.length > 0 ? reachable[0] : null;

  const waitS = boardEta !== null ? boardEta - walkToBoardS : NOMINAL_WAIT_S;

  const totalS = walkToBoardS + waitS + rideS + transferS + walkFromAlightS;

  return {
    candidate,
    walkToBoardS,
    waitS,
    firstBusEtaS,
    boardEtaS: boardEta,
    rideS,
    transferS,
    walkFromAlightS,
    totalS,
    exposedS: walkToBoardS + waitS + walkFromAlightS,
    arriveAt: new Date(now.getTime() + totalS * 1000),
    live,
    missedFirstBus: live && boardEta === null,
  };
}

/** How a journey lines up against a "reach there by" deadline. */
export interface Deadline {
  target: Date;
  /** Seconds to spare on arrival. Negative means late. */
  slackS: number;
  /** The latest you could set off and still make it. */
  leaveBy: Date;
  onTime: boolean;
}

export function checkDeadline(journey: TimedJourney, target: Date): Deadline {
  const slackS = Math.round((target.getTime() - journey.arriveAt.getTime()) / 1000);
  // Waiting at the stop is dead time you can spend indoors instead, so the
  // latest sensible departure is the deadline minus everything that is not
  // that wait.
  const committedS = journey.totalS - journey.waitS;
  return {
    target,
    slackS,
    leaveBy: new Date(target.getTime() - committedS * 1000),
    onTime: slackS >= 0,
  };
}

/** Parse an <input type="time"> value into today's (or tomorrow's) clock time. */
export function parseTargetTime(value: string, now: Date = new Date()): Date | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const hours = Number(m[1]);
  const mins = Number(m[2]);
  if (hours > 23 || mins > 59) return null;
  const target = new Date(now);
  target.setHours(hours, mins, 0, 0);
  // A time that has already passed means tomorrow.
  if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
  return target;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return '<1 min';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min`;
}
