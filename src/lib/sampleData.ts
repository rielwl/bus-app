import type { BusStop } from './types';

/**
 * Bundled fallbacks so the app still demonstrates end to end when an upstream
 * API is down. Shapes mirror the real responses exactly, so the same parsers
 * run over them. Times are generated relative to "now" on each call.
 */

/** A handful of real stops, including the CT Hub neighbourhood. */
export const SAMPLE_STOPS: Record<string, [number, number, string, string]> = {
  '07369': [103.86238, 1.31141, 'Aft Kallang Bahru', 'Lavender St'],
  '07361': [103.86189, 1.31168, 'Bef Kallang Bahru', 'Lavender St'],
  '07379': [103.86338, 1.31017, 'Aperia/Bef Kallang Rd', 'Lavender St'],
  '60011': [103.86377, 1.31472, 'Bendemeer Stn Exit A', 'Kallang Bahru'],
  '28009': [103.74066, 1.33235, 'Jurong East Int', 'Jurong Gateway Rd'],
  '01012': [103.85254, 1.29685, 'Hotel Grand Pacific', 'Victoria St'],
};

const iso = (secondsFromNow: number) =>
  new Date(Date.now() + secondsFromNow * 1000).toISOString();

const leg = (secondsFromNow: number, load: string, type: string) => ({
  time: iso(secondsFromNow),
  duration_ms: secondsFromNow * 1000,
  load,
  feature: 'WAB',
  type,
  monitored: 1,
});

/** Mirrors the arrivelah2 payload. */
export function sampleArrivals() {
  return {
    services: [
      { no: '13', operator: 'SBST', next: leg(95, 'SEA', 'DD'), subsequent: leg(640, 'SDA', 'SD') },
      { no: '133', operator: 'SBST', next: leg(410, 'SDA', 'SD'), subsequent: leg(1180, 'SEA', 'SD') },
      { no: '107', operator: 'SBST', next: leg(760, 'SEA', 'SD'), subsequent: leg(1520, 'SEA', 'SD') },
      { no: '141', operator: 'SBST', next: leg(-40, 'LSD', 'BD'), subsequent: leg(900, 'SEA', 'SD') },
    ],
  };
}

/** Mirrors the data.gov.sg v2 rainfall payload. */
export function sampleRainfall() {
  return {
    code: 0,
    data: {
      stations: [
        { id: 'S43', deviceId: 'S43', name: 'Kim Chuan Road', location: { latitude: 1.3399, longitude: 103.8878 } },
        { id: 'S109', deviceId: 'S109', name: 'Ang Mo Kio Avenue 5', location: { latitude: 1.3764, longitude: 103.8492 } },
        { id: 'S107', deviceId: 'S107', name: 'East Coast Parkway', location: { latitude: 1.3135, longitude: 103.9625 } },
        { id: 'S60', deviceId: 'S60', name: 'Sentosa', location: { latitude: 1.25, longitude: 103.8279 } },
      ],
      readings: [
        {
          timestamp: iso(-120),
          data: [
            { stationId: 'S43', value: 0.8 },
            { stationId: 'S109', value: 0 },
            { stationId: 'S107', value: 0.2 },
            { stationId: 'S60', value: 0 },
          ],
        },
      ],
      readingType: 'TB1 Rainfall 5 Minute Total F',
      readingUnit: 'mm',
    },
  };
}

/** Mirrors the data.gov.sg v2 two-hour forecast payload. */
export function sampleForecast() {
  return {
    code: 0,
    data: {
      area_metadata: [
        { name: 'Kallang', label_location: { latitude: 1.3123, longitude: 103.8624 } },
        { name: 'Geylang', label_location: { latitude: 1.318, longitude: 103.884 } },
        { name: 'City', label_location: { latitude: 1.292, longitude: 103.844 } },
        { name: 'Jurong East', label_location: { latitude: 1.3329, longitude: 103.7436 } },
      ],
      items: [
        {
          update_timestamp: iso(-300),
          timestamp: iso(-300),
          valid_period: { start: iso(-600), end: iso(6600), text: 'next two hours' },
          forecasts: [
            { area: 'Kallang', forecast: 'Light Rain' },
            { area: 'Geylang', forecast: 'Cloudy' },
            { area: 'City', forecast: 'Partly Cloudy (Day)' },
            { area: 'Jurong East', forecast: 'Thundery Showers' },
          ],
        },
      ],
    },
  };
}

export const SAMPLE_STOP_LIST: BusStop[] = Object.entries(SAMPLE_STOPS).map(
  ([code, [lng, lat, name, road]]) => ({ code, lng, lat, name, road }),
);

/**
 * A trimmed slice of services.json covering the sample stops, so the trip
 * planner still returns a journey when the network data fails to load.
 */
export const SAMPLE_SERVICES: Record<string, { name: string; routes: string[][] }> = {
  '133': {
    name: 'Ang Mo Kio Int ⇄ Shenton Way Ter',
    routes: [['60011', '07361', '07369', '07379', '01012']],
  },
  '13': {
    name: 'Bedok Int ⇄ Upp Serangoon',
    routes: [['07379', '07369', '07361', '60011', '28009']],
  },
  '61': {
    name: 'Eunos Int ⇄ Bukit Batok Int',
    routes: [['07369', '60011', '01012']],
  },
};
