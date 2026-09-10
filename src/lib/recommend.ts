import type { Recommendation, Verdict } from './types';

/** Bus is close enough that only a sprint gets you there. */
export const RUN_WINDOW_S = 150;
/** Comfortable walking window: leave now and you arrive with a little slack. */
export const LEAVE_WINDOW_S = 330;
/** Rain is expected soon, so anything sooner than this is worth moving for. */
export const BEAT_THE_RAIN_S = 900;
/** 5-minute rainfall total, in mm, that counts as heavy enough to shelter. */
export const HEAVY_RAIN_MM = 2.5;

const WET_FORECAST = /(rain|shower|thunder)/i;

/** True when a two-hour forecast string describes wet weather. */
export function isWetForecast(text: string | null | undefined): boolean {
  return !!text && WET_FORECAST.test(text);
}

export interface RecommendInput {
  /** Seconds until the soonest usable bus, or null when nothing is arriving. */
  etaSeconds: number | null;
  /** Service number of that bus, for the explanation. */
  service?: string | null;
  /** Highest 5-minute rainfall reading near the stop, in mm. */
  rainMm: number;
  /** Two-hour forecast text for the area around the stop. */
  forecastText?: string | null;
}

function minutes(seconds: number): string {
  if (seconds < 60) return 'under a minute';
  const m = Math.round(seconds / 60);
  return m === 1 ? '1 minute' : `${m} minutes`;
}

/**
 * Decide whether to run for the bus, stroll, or stay dry.
 *
 * Rules are checked in order — the first that matches wins:
 *  1. Nothing arriving            -> WAIT
 *  2. Bus within the run window   -> RUN   (rain is irrelevant; it is now or never)
 *  3. Heavy rain, time to spare   -> WAIT  (do not get soaked for a bus you can still catch later)
 *  4. Light rain                  -> LEAVE NOW if close, otherwise WAIT under cover
 *  5. Dry now but rain forecast   -> LEAVE NOW if the bus is soon enough to beat it
 *  6. Dry, bus within walk window -> LEAVE NOW
 *  7. Otherwise                   -> NO RUSH
 */
export function recommend(input: RecommendInput): Recommendation {
  const { etaSeconds, rainMm, forecastText } = input;
  const bus = input.service ? `Bus ${input.service}` : 'The next bus';
  const wetSoon = isWetForecast(forecastText);
  const raining = rainMm > 0;
  const heavy = rainMm >= HEAVY_RAIN_MM;

  const make = (verdict: Verdict, headline: string, reason: string): Recommendation => ({
    verdict,
    headline,
    reason,
  });

  if (etaSeconds === null) {
    return make(
      'WAIT',
      'Nothing to catch',
      raining
        ? 'No arrivals are being reported for this stop, and it is raining. Stay under cover and check again shortly.'
        : 'No arrivals are being reported for this stop. Check the stop code, or try again in a few minutes.',
    );
  }

  if (etaSeconds <= RUN_WINDOW_S) {
    const when = etaSeconds <= 30 ? 'is pulling in now' : `arrives in ${minutes(etaSeconds)}`;
    return make(
      'RUN',
      'Go, go, go',
      raining
        ? `${bus} ${when} and it is raining — sprinting beats standing in it for the next one.`
        : `${bus} ${when}. That is too close to walk, so run for it.`,
    );
  }

  if (heavy) {
    return make(
      'WAIT',
      'Sit this one out',
      `Heavy rain nearby (${rainMm.toFixed(1)} mm in the last 5 minutes) and ${bus.toLowerCase()} is still ${minutes(etaSeconds)} away. Stay dry — you can leave once it eases.`,
    );
  }

  if (raining) {
    if (etaSeconds <= LEAVE_WINDOW_S) {
      return make(
        'LEAVE NOW',
        'Walk it, quickly',
        `Light rain (${rainMm.toFixed(1)} mm) and ${bus.toLowerCase()} is ${minutes(etaSeconds)} away. Leave now and you will only be out in it briefly.`,
      );
    }
    return make(
      'WAIT',
      'Stay under cover',
      `It is drizzling and the next bus is ${minutes(etaSeconds)} away. No reason to wait at an open stop — head off in a few minutes.`,
    );
  }

  if (wetSoon) {
    if (etaSeconds <= BEAT_THE_RAIN_S) {
      return make(
        'LEAVE NOW',
        'Beat the weather',
        `Dry right now, but the two-hour forecast says "${forecastText}". ${bus} is ${minutes(etaSeconds)} away — go before it turns.`,
      );
    }
    return make(
      'NO RUSH',
      'You have time',
      `Rain is forecast ("${forecastText}") but ${bus.toLowerCase()} is not for another ${minutes(etaSeconds)}. Finish up, then head out.`,
    );
  }

  if (etaSeconds <= LEAVE_WINDOW_S) {
    return make(
      'LEAVE NOW',
      'Start walking',
      `Dry outside and ${bus.toLowerCase()} is ${minutes(etaSeconds)} away — a steady walk gets you there in time.`,
    );
  }

  return make(
    'NO RUSH',
    'Take your time',
    `It is dry, the forecast is clear${forecastText ? ` ("${forecastText}")` : ''}, and ${bus.toLowerCase()} is ${minutes(etaSeconds)} away.`,
  );
}
