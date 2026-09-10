import { describe, expect, it } from 'vitest';
import {
  NOMINAL_WAIT_S,
  checkDeadline,
  formatDuration,
  parseTargetTime,
  rideSeconds,
  timeJourney,
  walkSeconds,
} from './journey';
import type { RouteCandidate } from './network';
import type { Arrival, ServiceArrivals } from './types';

// Built from local components, not an ISO offset: parseTargetTime works in
// local clock time, so a fixed offset would make these tests pass in UTC+8 and
// fail on a UTC CI runner.
const NOW = new Date(2026, 8, 10, 13, 0, 0);

const ride = (service: string, km: number, stopCount: number) => ({
  service,
  dir: 0,
  board: 'A1',
  alight: 'A4',
  stopCount,
  km,
  path: ['A1', 'A4'],
});

const candidate = (over: Partial<RouteCandidate> = {}): RouteCandidate => ({
  rides: [ride('13', 3, 6)],
  walkToBoardKm: 0.2,
  walkFromAlightKm: 0.15,
  transferWalkKm: 0,
  ...over,
});

const leg = (etaSeconds: number): Arrival => ({
  etaSeconds,
  time: new Date(NOW.getTime() + etaSeconds * 1000).toISOString(),
  load: 'SEA',
  feature: 'WAB',
  type: 'SD',
});

const arrivals = (no: string, next: number | null, subsequent: number | null): ServiceArrivals[] => [
  {
    no,
    operator: 'SBST',
    next: next === null ? null : leg(next),
    subsequent: subsequent === null ? null : leg(subsequent),
  },
];

describe('speed model', () => {
  it('walks at a believable pace', () => {
    // 1 km straight-line becomes 1.35 km of pavement, which at 1.3 m/s is ~17 min.
    expect(walkSeconds(1)).toBeGreaterThan(900);
    expect(walkSeconds(1)).toBeLessThan(1200);
    expect(walkSeconds(0)).toBe(0);
  });

  it('charges for distance and for every intermediate stop', () => {
    const short = rideSeconds(3, 6);
    const sameDistanceMoreStops = rideSeconds(3, 12);
    expect(sameDistanceMoreStops).toBeGreaterThan(short);
    // 3 km over 6 stops should land in single-digit minutes, not 30.
    expect(short).toBeGreaterThan(300);
    expect(short).toBeLessThan(900);
  });
});

describe('timeJourney', () => {
  it('uses the live arrival for the boarding wait', () => {
    const j = timeJourney(candidate(), arrivals('13', 600, 1200), NOW);
    expect(j.live).toBe(true);
    expect(j.firstBusEtaS).toBe(600);
    expect(j.waitS).toBe(600 - j.walkToBoardS);
    expect(j.missedFirstBus).toBe(false);
    expect(j.totalS).toBe(
      j.walkToBoardS + j.waitS + j.rideS + j.transferS + j.walkFromAlightS,
    );
  });

  it('skips a bus that arrives before you could walk to the stop', () => {
    const j = timeJourney(candidate(), arrivals('13', 30, 900), NOW);
    expect(j.firstBusEtaS).toBe(30);
    // 30 s is unreachable, so it plans around the 900 s bus instead.
    expect(j.waitS).toBe(900 - j.walkToBoardS);
    expect(j.missedFirstBus).toBe(false);
  });

  it('flags a journey where no reported bus is reachable', () => {
    const j = timeJourney(candidate(), arrivals('13', 20, null), NOW);
    expect(j.missedFirstBus).toBe(true);
    expect(j.waitS).toBe(NOMINAL_WAIT_S);
  });

  it('falls back to a nominal wait when the service is not in the feed', () => {
    const j = timeJourney(candidate(), arrivals('999', 300, 900), NOW);
    expect(j.live).toBe(false);
    expect(j.firstBusEtaS).toBeNull();
    expect(j.waitS).toBe(NOMINAL_WAIT_S);
  });

  it('adds a transfer penalty for a two-bus trip', () => {
    const direct = timeJourney(candidate(), arrivals('13', 600, null), NOW);
    const twoLegs = timeJourney(
      candidate({ rides: [ride('13', 2, 4), ride('61', 2, 4)] }),
      arrivals('13', 600, null),
      NOW,
    );
    expect(direct.transferS).toBe(0);
    expect(twoLegs.transferS).toBeGreaterThan(0);
    expect(twoLegs.totalS).toBeGreaterThan(direct.totalS);
  });

  it('counts only the walks and the stop wait as exposure, not the ride', () => {
    const j = timeJourney(candidate(), arrivals('13', 600, null), NOW);
    expect(j.exposedS).toBe(j.walkToBoardS + j.waitS + j.walkFromAlightS);
    expect(j.exposedS).toBeLessThan(j.totalS);
  });
});

describe('deadlines', () => {
  it('reports slack when the trip lands early', () => {
    const j = timeJourney(candidate(), arrivals('13', 300, null), NOW);
    const target = new Date(j.arriveAt.getTime() + 600_000);
    const d = checkDeadline(j, target);
    expect(d.onTime).toBe(true);
    expect(d.slackS).toBe(600);
  });

  it('reports a negative slack when the trip lands late', () => {
    const j = timeJourney(candidate(), arrivals('13', 300, null), NOW);
    const target = new Date(j.arriveAt.getTime() - 300_000);
    const d = checkDeadline(j, target);
    expect(d.onTime).toBe(false);
    expect(d.slackS).toBe(-300);
  });

  it('excludes the stop wait from the latest sensible departure', () => {
    const j = timeJourney(candidate(), arrivals('13', 900, null), NOW);
    const d = checkDeadline(j, new Date(j.arriveAt.getTime()));
    const committed = j.totalS - j.waitS;
    expect(Math.round((d.target.getTime() - d.leaveBy.getTime()) / 1000)).toBe(committed);
  });
});

describe('parseTargetTime', () => {
  it('reads a time later today', () => {
    const t = parseTargetTime('18:30', NOW)!;
    expect(t.getHours()).toBe(18);
    expect(t.getMinutes()).toBe(30);
    expect(t.getDate()).toBe(NOW.getDate());
  });

  it('rolls a time that has already passed over to tomorrow', () => {
    const t = parseTargetTime('09:00', NOW)!;
    expect(t.getHours()).toBe(9);
    expect(t.getTime()).toBeGreaterThan(NOW.getTime());
    expect(t.getDate()).toBe(NOW.getDate() + 1);
  });

  it('rejects nonsense', () => {
    expect(parseTargetTime('', NOW)).toBeNull();
    expect(parseTargetTime('25:00', NOW)).toBeNull();
    expect(parseTargetTime('half four', NOW)).toBeNull();
  });
});

describe('formatDuration', () => {
  it('reads naturally at every scale', () => {
    expect(formatDuration(30)).toBe('<1 min');
    expect(formatDuration(600)).toBe('10 min');
    expect(formatDuration(3900)).toBe('1 h 5 min');
    expect(formatDuration(-50)).toBe('<1 min');
  });
});

describe('which bus the plan actually catches', () => {
  it('separates the next bus from the one you can board', () => {
    // 30 s is unreachable on a 3-4 min walk; 900 s is the one you really catch.
    const j = timeJourney(candidate(), arrivals('13', 30, 900), NOW);
    expect(j.firstBusEtaS).toBe(30);
    expect(j.boardEtaS).toBe(900);
  });

  it('reports the same bus for both when the next one is reachable', () => {
    const j = timeJourney(candidate(), arrivals('13', 600, 1200), NOW);
    expect(j.firstBusEtaS).toBe(600);
    expect(j.boardEtaS).toBe(600);
  });

  it('has no boardable bus when every reported one is too soon', () => {
    const j = timeJourney(candidate(), arrivals('13', 20, null), NOW);
    expect(j.boardEtaS).toBeNull();
    expect(j.missedFirstBus).toBe(true);
  });
});
