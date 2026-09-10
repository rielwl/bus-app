import { describe, expect, it } from 'vitest';
import { isWetForecast, recommend } from './recommend';

const base = { rainMm: 0, forecastText: 'Partly Cloudy (Day)' };
const verdict = (over: Partial<Parameters<typeof recommend>[0]>) =>
  recommend({ ...base, etaSeconds: 600, ...over }).verdict;

describe('isWetForecast', () => {
  it('flags rain, showers and thunder', () => {
    expect(isWetForecast('Light Rain')).toBe(true);
    expect(isWetForecast('Passing Showers')).toBe(true);
    expect(isWetForecast('Thundery Showers')).toBe(true);
  });

  it('does not flag dry descriptions', () => {
    expect(isWetForecast('Partly Cloudy (Day)')).toBe(false);
    expect(isWetForecast('Fair (Night)')).toBe(false);
    expect(isWetForecast('Hazy')).toBe(false);
    expect(isWetForecast(null)).toBe(false);
  });
});

describe('recommend', () => {
  it('waits when nothing is arriving', () => {
    expect(verdict({ etaSeconds: null })).toBe('WAIT');
  });

  it('runs for an imminent bus regardless of weather', () => {
    expect(verdict({ etaSeconds: 60 })).toBe('RUN');
    expect(verdict({ etaSeconds: 60, rainMm: 8 })).toBe('RUN');
    expect(verdict({ etaSeconds: 0, rainMm: 0 })).toBe('RUN');
  });

  it('shelters from heavy rain when there is time to spare', () => {
    expect(verdict({ etaSeconds: 400, rainMm: 3 })).toBe('WAIT');
    expect(verdict({ etaSeconds: 1200, rainMm: 9.4 })).toBe('WAIT');
  });

  it('dashes through light rain for a close bus, but shelters from a far one', () => {
    expect(verdict({ etaSeconds: 300, rainMm: 0.4 })).toBe('LEAVE NOW');
    expect(verdict({ etaSeconds: 700, rainMm: 0.4 })).toBe('WAIT');
  });

  it('leaves early to beat a wet forecast', () => {
    expect(verdict({ etaSeconds: 600, forecastText: 'Thundery Showers' })).toBe('LEAVE NOW');
  });

  it('does not rush when the rain is forecast but the bus is far off', () => {
    expect(verdict({ etaSeconds: 1500, forecastText: 'Thundery Showers' })).toBe('NO RUSH');
  });

  it('walks in dry weather when the bus is within the walking window', () => {
    expect(verdict({ etaSeconds: 300 })).toBe('LEAVE NOW');
  });

  it('takes it easy when it is dry and the bus is far off', () => {
    expect(verdict({ etaSeconds: 900 })).toBe('NO RUSH');
  });

  it('always explains itself', () => {
    for (const eta of [null, 0, 100, 300, 600, 1800]) {
      for (const rainMm of [0, 0.4, 5]) {
        const r = recommend({ etaSeconds: eta, rainMm, forecastText: 'Light Rain', service: '13' });
        expect(r.reason.length).toBeGreaterThan(20);
        expect(r.headline.length).toBeGreaterThan(3);
        expect(['RUN', 'LEAVE NOW', 'NO RUSH', 'WAIT']).toContain(r.verdict);
      }
    }
  });

  it('names the service in the explanation when known', () => {
    expect(recommend({ etaSeconds: 60, rainMm: 0, service: '133' }).reason).toContain('Bus 133');
  });
});
