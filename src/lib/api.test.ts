import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchArrivals,
  fetchForecast,
  fetchRainfall,
  fetchStops,
  rainMmNearby,
  soonestBoardable,
} from './api';
import { SAMPLE_STOPS, sampleArrivals, sampleForecast, sampleRainfall } from './sampleData';

/** Aft Kallang Bahru, the stop next to CT Hub. */
const AT = { lat: 1.31141, lng: 103.86238 };

function mockFetchOnce(body: unknown, ok = true) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => body })),
  );
}

function mockFetchFails() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('network down');
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('parsers over real response shapes', () => {
  it('reads the stops map', async () => {
    mockFetchOnce(SAMPLE_STOPS);
    const { value, fromSample } = await fetchStops();
    expect(fromSample).toBe(false);
    expect(value.get('07369')).toEqual({
      code: '07369',
      lng: 103.86238,
      lat: 1.31141,
      name: 'Aft Kallang Bahru',
      road: 'Lavender St',
    });
  });

  it('reads arrivals and sorts the soonest first', async () => {
    mockFetchOnce(sampleArrivals());
    const { value } = await fetchArrivals('07369');
    expect(value).toHaveLength(4);
    // 141 is already past the stop (negative ETA), so it sorts first.
    expect(value[0].no).toBe('141');
    expect(value[0].next!.etaSeconds).toBeLessThan(0);
    expect(value[1].no).toBe('13');
  });

  it('skips buses that have already left when picking one to catch', async () => {
    mockFetchOnce(sampleArrivals());
    const { value } = await fetchArrivals('07369');
    const soonest = soonestBoardable(value);
    expect(soonest?.service).toBe('13');
    expect(soonest?.etaSeconds).toBeGreaterThan(0);
  });

  it('reads rainfall and locates the nearest station', async () => {
    mockFetchOnce(sampleRainfall());
    const { value } = await fetchRainfall(AT);
    expect(value.nearest?.stationName).toBe('Kim Chuan Road');
    expect(value.nearest!.distanceKm).toBeLessThan(5);
    expect(rainMmNearby(value)).toBeCloseTo(0.8);
  });

  it('reads the two-hour forecast for the nearest area', async () => {
    mockFetchOnce(sampleForecast());
    const { value } = await fetchForecast(AT);
    expect(value.area).toBe('Kallang');
    expect(value.text).toBe('Light Rain');
    expect(value.validEnd).not.toBe('');
  });
});

describe('sample-data fallback', () => {
  it('falls back when the network fails', async () => {
    mockFetchFails();
    const arrivals = await fetchArrivals('07369');
    expect(arrivals.fromSample).toBe(true);
    expect(arrivals.error).toBe('network down');
    expect(arrivals.value.length).toBeGreaterThan(0);
  });

  it('falls back on a non-200 response', async () => {
    mockFetchOnce({}, false);
    const rain = await fetchRainfall(AT);
    expect(rain.fromSample).toBe(true);
    expect(rain.error).toBe('HTTP 500');
    expect(rain.value.nearest).not.toBeNull();
  });

  it('falls back on a valid response in an unexpected shape', async () => {
    mockFetchOnce({ nope: true });
    const fc = await fetchForecast(AT);
    expect(fc.fromSample).toBe(true);
    expect(fc.value.area).toBe('Kallang');
  });
});
