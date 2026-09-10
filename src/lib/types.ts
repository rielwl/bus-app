export type Verdict = 'RUN' | 'LEAVE NOW' | 'NO RUSH' | 'WAIT';

/** Bus stop as published by data.busrouter.sg: [lng, lat, name, road]. */
export interface BusStop {
  code: string;
  name: string;
  road: string;
  lat: number;
  lng: number;
}

export interface Arrival {
  /** Seconds until arrival. Negative means the bus is at/past the stop. */
  etaSeconds: number;
  /** ISO timestamp of the arrival. */
  time: string;
  /** SEA = seats available, SDA = standing, LSD = limited standing. */
  load: string;
  /** WAB = wheelchair accessible. */
  feature: string;
  /** SD = single deck, DD = double deck, BD = bendy. */
  type: string;
}

export interface ServiceArrivals {
  no: string;
  operator: string;
  next: Arrival | null;
  subsequent: Arrival | null;
}

export interface RainReading {
  stationId: string;
  stationName: string;
  /** Millimetres in the last 5-minute window. */
  value: number;
  /** Kilometres from the bus stop. */
  distanceKm: number;
}

export interface RainNow {
  timestamp: string;
  nearest: RainReading | null;
  /** Stations within the search radius that are recording rain. */
  wetNearby: RainReading[];
  radiusKm: number;
}

export interface Forecast {
  area: string;
  text: string;
  distanceKm: number;
  validStart: string;
  validEnd: string;
  validText: string;
}

export interface Recommendation {
  verdict: Verdict;
  headline: string;
  reason: string;
}

export interface LatLng {
  lat: number;
  lng: number;
}

/** Either end of a planned trip: a chosen bus stop, or the device's location. */
export interface Place {
  kind: 'stop' | 'here';
  label: string;
  lat: number;
  lng: number;
  /** Set when `kind` is 'stop'. */
  code?: string;
}
