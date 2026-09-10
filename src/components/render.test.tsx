import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App from '../App';
import { StopView } from './StopView';
import { ArrivalsList } from './ArrivalsList';
import { StopSearch } from './StopSearch';
import { VerdictCard } from './VerdictCard';
import { WeatherPanel } from './WeatherPanel';
import { recommend } from '../lib/recommend';
import type { BusStop, Forecast, RainNow, ServiceArrivals } from '../lib/types';

const STOP: BusStop = {
  code: '07369',
  name: 'Aft Kallang Bahru',
  road: 'Lavender St',
  lat: 1.31141,
  lng: 103.86238,
};

const SERVICES: ServiceArrivals[] = [
  {
    no: '133',
    operator: 'SBST',
    next: { etaSeconds: 95, time: '2026-09-10T13:20:00+08:00', load: 'SEA', feature: 'WAB', type: 'DD' },
    subsequent: { etaSeconds: 640, time: '2026-09-10T13:29:00+08:00', load: 'SDA', feature: 'WAB', type: 'SD' },
  },
  {
    no: '61',
    operator: 'SBST',
    next: { etaSeconds: 700, time: '2026-09-10T13:30:00+08:00', load: 'LSD', feature: '', type: 'BD' },
    subsequent: null,
  },
];

const RAIN: RainNow = {
  timestamp: '2026-09-10T13:15:00+08:00',
  nearest: { stationId: 'S43', stationName: 'Towner Road', value: 1.2, distanceKm: 1.23 },
  wetNearby: [{ stationId: 'S43', stationName: 'Towner Road', value: 1.2, distanceKm: 1.23 }],
  radiusKm: 5,
};

const FORECAST: Forecast = {
  area: 'Kallang',
  text: 'Light Rain',
  distanceKm: 0.08,
  validStart: '2026-09-10T13:00:00+08:00',
  validEnd: '2026-09-10T15:00:00+08:00',
  validText: '1.00 pm to 3.00 pm',
};

describe('rendering', () => {
  it('renders the verdict card with the verdict word and reason', () => {
    const advice = recommend({ etaSeconds: 95, service: '133', rainMm: 1.2, forecastText: 'Light Rain' });
    const html = renderToStaticMarkup(<VerdictCard advice={advice} stop={STOP} etaSeconds={95} />);
    expect(html).toContain('RUN');
    expect(html).toContain('v-run');
    expect(html).toContain('Aft Kallang Bahru');
    expect(html).toContain('Bus 133');
  });

  it('gives each verdict its own colour class', () => {
    const cases = [
      { eta: 95, rainMm: 0, text: 'Fair (Day)', cls: 'v-run' },
      { eta: 300, rainMm: 0, text: 'Fair (Day)', cls: 'v-leave' },
      { eta: 1500, rainMm: 0, text: 'Fair (Day)', cls: 'v-norush' },
      { eta: 600, rainMm: 5, text: 'Thundery Showers', cls: 'v-wait' },
    ];
    for (const c of cases) {
      const advice = recommend({ etaSeconds: c.eta, rainMm: c.rainMm, forecastText: c.text });
      const html = renderToStaticMarkup(<VerdictCard advice={advice} stop={STOP} etaSeconds={c.eta} />);
      expect(html, `${c.cls} for eta=${c.eta}`).toContain(c.cls);
    }
  });

  it('renders every service with its ETA and load', () => {
    const html = renderToStaticMarkup(<ArrivalsList services={SERVICES} stop={STOP} />);
    expect(html).toContain('133');
    expect(html).toContain('61');
    expect(html).toContain('2 min');
    expect(html).toContain('Seats');
    expect(html).toContain('Packed');
    expect(html).toContain('no later bus');
    expect(html).toContain('2 services');
  });

  it('tells the user when nothing is arriving', () => {
    const html = renderToStaticMarkup(<ArrivalsList services={[]} stop={STOP} />);
    expect(html).toContain('Nothing is arriving right now');
    expect(html).toContain('0 services');
  });

  it('renders both weather tiles', () => {
    const html = renderToStaticMarkup(<WeatherPanel rain={RAIN} forecast={FORECAST} rainMm={1.2} />);
    expect(html).toContain('Rain now');
    expect(html).toContain('Towner Road');
    expect(html).toContain('Kallang');
    expect(html).toContain('Light Rain');
    expect(html).toContain('1 station within 5 km reporting rain');
    expect(html).toContain('tile wet');
  });

  it('reports a dry sky when no station is wet', () => {
    const dry: RainNow = { ...RAIN, nearest: { ...RAIN.nearest!, value: 0 }, wetNearby: [] };
    const html = renderToStaticMarkup(<WeatherPanel rain={dry} forecast={{ ...FORECAST, text: 'Fair (Day)' }} rainMm={0} />);
    expect(html).toContain('Dry');
    expect(html).toContain('No rain at any station within 5 km');
    expect(html).not.toContain('tile wet');
  });

  it('renders the search box and suggestions', () => {
    const html = renderToStaticMarkup(
      <StopSearch value="073" onChange={() => {}} onSubmit={() => {}} suggestions={[STOP]} activeCode="07369" disabled={false} />,
    );
    expect(html).toContain('Bus stop code');
    expect(html).toContain('07369');
    expect(html).toContain('chip active');
  });

  it('renders the app shell with both tabs, planner first', () => {
    const html = renderToStaticMarkup(<App />);
    expect(html).toContain('Escape from CT Hub');
    expect(html).toContain('Plan a trip');
    expect(html).toContain('Just this stop');
    // The planner is the default tab and waits on the route network.
    expect(html).toContain('Loading bus network');
    expect(html).toContain('Reach there by');
  });

  it('renders the single-stop tab in its loading state', () => {
    const html = renderToStaticMarkup(<StopView stops={null} />);
    expect(html).toContain('skeleton');
    expect(html).toContain('Checking buses and skies');
  });
});
