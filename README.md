# Escape from CT Hub

A small phone-sized web app that answers one question: should you run for the bus, or stay
inside because it is raining?

Enter a Singapore bus stop code and it shows the next arrivals, rain falling nearby, the
two-hour forecast, and a single verdict — **RUN**, **LEAVE NOW**, **NO RUSH** or **WAIT** —
with a sentence explaining why.

## Running it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # 28 unit and render tests
npm run build    # type-check + production bundle
```

Requires Node 18+. Built with Vite, React and TypeScript; no other runtime dependencies.

## Data sources

All four are public and CORS-open, so the browser calls them directly — there is no backend.

| Data | Endpoint |
| --- | --- |
| Bus stops (5,208 of them) | `https://data.busrouter.sg/v1/stops.json` |
| Bus arrivals | `https://arrivelah2.busrouter.sg/?id=<CODE>` |
| Rainfall, 5-min totals | `https://api-open.data.gov.sg/v2/real-time/api/rainfall` |
| Two-hour forecast | `https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast` |

Note: the `busrouter.sg/data/2/bus-stops.json` path that this project was originally pointed at
returns 404. `data.busrouter.sg/v1/stops.json` is the working equivalent, and its shape is
`{ "07369": [lng, lat, name, road] }`.

The rainfall and forecast feeds are Singapore-wide, so the app picks the station and forecast
area nearest the chosen stop (haversine distance) and only counts rain within 5 km.

## The recommendation

`src/lib/recommend.ts` is a pure function, and the rules are checked in order — first match
wins:

1. Nothing arriving → **WAIT**
2. Bus within 2.5 min → **RUN** (weather is irrelevant; it is now or never)
3. Heavy rain (≥ 2.5 mm/5 min) with time to spare → **WAIT** — do not get soaked for a bus you
   can still catch later
4. Light rain → **LEAVE NOW** if the bus is within 5.5 min, otherwise **WAIT** under cover
5. Dry now but rain forecast → **LEAVE NOW** if the bus is within 15 min, else **NO RUSH**
6. Dry, bus within 5.5 min → **LEAVE NOW**
7. Otherwise → **NO RUSH**

The thresholds are named constants at the top of that file. Every branch is covered by tests in
`recommend.test.ts`.

## States

- **Loading** — a shimmer skeleton on first load; later refreshes show "refreshing…" in the
  footer rather than blanking the screen.
- **Error** — an unknown stop code gets an inline message and a retry button.
- **Last updated** — a relative timestamp in the footer, refreshed automatically every 30 s.
  Between fetches a 1 s tick counts the ETAs down so they never look frozen.
- **Sample data** — if any feed fails, times out (10 s) or returns an unexpected shape, bundled
  demo data from `src/lib/sampleData.ts` stands in and an amber banner says which feed is
  standing in and why. The samples mirror the real payload shapes exactly, so the same parsers
  run over them.

## Layout

```
src/
  App.tsx                 state, fetching, auto-refresh
  lib/api.ts              fetch + parse + sample-data fallback
  lib/recommend.ts        the decision rules
  lib/geo.ts              haversine, nearest-of
  lib/format.ts           ETA / clock / "3m ago" formatting
  lib/sampleData.ts       offline fallbacks
  components/             VerdictCard, ArrivalsList, WeatherPanel, StopSearch
```

The default stop is `07369` (Aft Kallang Bahru, Lavender St) — the closest stop to CT Hub at
2 Kallang Avenue, about 120 m away. Your last-used stop is remembered in `localStorage`.
