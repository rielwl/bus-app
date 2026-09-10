import { describe, expect, it } from 'vitest';
import { planRoutes, stopsNear } from './network';
import type { BusNetwork } from './network';
import { decodePolyline } from './polyline';
import type { BusStop } from './types';

/** A toy grid of stops along a line, ~250 m apart, plus one off to the side. */
const RAW: [string, number, number, string][] = [
  ['A1', 1.3000, 103.8000, 'Alpha'],
  ['A2', 1.3020, 103.8000, 'Bravo'],
  ['A3', 1.3040, 103.8000, 'Charlie'],
  ['A4', 1.3060, 103.8000, 'Delta'],
  ['B1', 1.3040, 103.8030, 'Echo'],
  ['B2', 1.3040, 103.8060, 'Foxtrot'],
  ['Z9', 1.4000, 103.9000, 'Faraway'],
];

const stops = new Map<string, BusStop>(
  RAW.map(([code, lat, lng, name]) => [code, { code, lat, lng, name, road: 'Test Rd' }]),
);

function net(routes: Record<string, string[][]>): BusNetwork {
  const services = new Map(
    Object.entries(routes).map(([no, r]) => [no, { no, name: no, routes: r }]),
  );
  const byStop = new Map<string, { no: string; dir: number; idx: number }[]>();
  for (const [no, r] of Object.entries(routes)) {
    r.forEach((seq, dir) =>
      seq.forEach((code, idx) => {
        if (!byStop.has(code)) byStop.set(code, []);
        byStop.get(code)!.push({ no, dir, idx });
      }),
    );
  }
  return { services, byStop };
}

const at = (code: string, km = 0) => [{ stop: stops.get(code)!, km }];

describe('stopsNear', () => {
  it('finds stops within walking range, nearest first', () => {
    const near = stopsNear({ lat: 1.3005, lng: 103.8 }, stops, 0.8);
    expect(near[0].stop.code).toBe('A1');
    expect(near.map((n) => n.stop.code)).toContain('A2');
    expect(near.map((n) => n.stop.code)).not.toContain('Z9');
  });

  it('returns nothing when every stop is out of range', () => {
    expect(stopsNear({ lat: 1.9, lng: 103.2 }, stops, 0.8)).toEqual([]);
  });
});

describe('planRoutes', () => {
  const N = net({ '10': [['A1', 'A2', 'A3', 'A4']], '20': [['A3', 'B1', 'B2']] });

  it('finds a direct ride and counts its stops', () => {
    const [r] = planRoutes(N, stops, at('A1'), at('A4'));
    expect(r.rides).toHaveLength(1);
    expect(r.rides[0].service).toBe('10');
    expect(r.rides[0].stopCount).toBe(3);
    expect(r.rides[0].path).toEqual(['A1', 'A2', 'A3', 'A4']);
    expect(r.rides[0].km).toBeGreaterThan(0);
  });

  it('will not ride a route backwards', () => {
    // '10' only runs A1 -> A4, so A4 -> A1 has no direct option.
    const routes = planRoutes(N, stops, at('A4'), at('A1'));
    expect(routes.every((r) => r.rides.length > 1 || r.rides[0].service !== '10')).toBe(true);
  });

  it('chains two services through a shared stop', () => {
    const [r] = planRoutes(N, stops, at('A1'), at('B2'));
    expect(r.rides).toHaveLength(2);
    expect(r.rides[0].service).toBe('10');
    expect(r.rides[0].alight).toBe('A3');
    expect(r.rides[1].service).toBe('20');
    expect(r.rides[1].board).toBe('A3');
    expect(r.rides[1].alight).toBe('B2');
  });

  it('prefers the direct ride over a transfer to the same place', () => {
    const withExpress = net({
      '10': [['A1', 'A2', 'A3', 'A4']],
      '20': [['A3', 'B1', 'B2']],
      '30': [['A1', 'B2']],
    });
    const [best] = planRoutes(withExpress, stops, at('A1'), at('B2'));
    expect(best.rides).toHaveLength(1);
    expect(best.rides[0].service).toBe('30');
  });

  it('returns nothing when the two ends do not connect', () => {
    expect(planRoutes(N, stops, at('A1'), at('Z9'))).toEqual([]);
  });

  it('carries the walking distance at each end through to the candidate', () => {
    const [r] = planRoutes(N, stops, at('A1', 0.3), at('A4', 0.2));
    expect(r.walkToBoardKm).toBeCloseTo(0.3);
    expect(r.walkFromAlightKm).toBeCloseTo(0.2);
  });
});

describe('decodePolyline', () => {
  it('round-trips a known encoding to Singapore coordinates', () => {
    const pts = decodePolyline('}pjGk~yxR_@w@pEsB');
    expect(pts.length).toBe(3);
    const [lat, lng] = pts[0];
    expect(lat).toBeGreaterThan(1.2);
    expect(lat).toBeLessThan(1.5);
    expect(lng).toBeGreaterThan(103.6);
    expect(lng).toBeLessThan(104.1);
  });

  it('handles an empty string', () => {
    expect(decodePolyline('')).toEqual([]);
  });
});
