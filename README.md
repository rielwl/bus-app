# Escape from CT Hub

A phone-sized Singapore bus app that answers one question the schedule cannot: **should you go
now, or stay dry?**

Live at **https://rielwl.github.io/bus-app/**

Two tabs:

- **Plan a trip** — from → to → *reach there by*. Finds direct and one-transfer bus routes, times
  them door to door against live arrivals, draws the real route geometry, and says whether the
  weather and your deadline mean **RUN**, **LEAVE NOW**, **NO RUSH** or **WAIT**.
- **Just this stop** — the quick check. One stop code, its next arrivals, the rain, one verdict.

## Running it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # 70 unit and render tests
npm run build    # type-check + production bundle
```

Requires Node 18+. Vite, React and TypeScript, and **nothing else** — no map library, no routing
engine, no state manager. 59 KB gzipped.

## Data sources

All public, all CORS-open, so the browser calls them directly and there is no backend.

| Data | Endpoint |
| --- | --- |
| Bus stops (5,208) | `https://data.busrouter.sg/v1/stops.json` |
| Service routes (605) | `https://data.busrouter.sg/v1/services.json` |
| Route geometry | `https://data.busrouter.sg/v1/routes.json` |
| Live arrivals | `https://arrivelah2.busrouter.sg/?id=<CODE>` |
| Rainfall, 5-min totals | `https://api-open.data.gov.sg/v2/real-time/api/rainfall` |
| Two-hour forecast | `https://api-open.data.gov.sg/v2/real-time/api/two-hr-forecast` |

Note: `busrouter.sg/data/2/bus-stops.json` returns 404. `data.busrouter.sg/v1/stops.json` is the
working equivalent, shaped `{ "07369": [lng, lat, name, road] }`.

The weather feeds are Singapore-wide, so the app picks the rain station and forecast area nearest
each end of your trip by haversine distance, and only counts rain within 5 km.

## How the trip planner works

`services.json` gives an ordered stop sequence per service per direction. That is enough to route
on directly:

1. **Ends** — find every stop within 800 m of each end (the origin can be your GPS position).
2. **Direct** — any service that calls at an origin stop and later at a destination stop.
3. **One transfer** — index every stop reachable *forward* from the origin and every stop that
   reaches the destination *backward*, then intersect. Two buses is the deliberate ceiling: a
   third leg is rarely what anyone actually does, and each leg multiplies the estimate's error.
4. **Rank** cheaply (distance + stop count + walk + transfer penalty), keep the best five, and
   only then spend network requests on live arrivals for those boarding stops.

Indexing 605 services takes ~7 ms and a search ~1 ms, so it all runs in the browser.

### Timing, and what is actually known

Only **the wait for your first bus is live**. Everything else is modelled, and the UI says so:

| Quantity | How |
| --- | --- |
| Walk | 1.3 m/s with a 1.35× detour factor for real streets |
| Ride | route distance at 27 km/h + 25 s per intermediate stop |
| Transfer | 6 min connecting wait + ≥1 min between bays |
| First wait | **live**, from arrivelah |

A bus that arrives sooner than you could walk to the stop is not counted as catchable — the plan
uses the next one, and the card tells you the near one was unreachable.

### The map

No tiles and no map library. `routes.json` publishes each service's road shape as a Google encoded
polyline; a twenty-line decoder turns it into coordinates, the stretch between your boarding and
alighting stops is clipped out, and the whole thing is projected (equirectangular, longitude scaled
by cos(latitude) so the shape stays true) into an inline SVG with the walking legs dashed.

## The recommendation

Two pure functions in `src/lib/recommend.ts`, both first-match-wins with named thresholds.

`recommend` — single stop:

1. Nothing arriving → **WAIT**
2. Bus within 2.5 min → **RUN** (weather is irrelevant; it is now or never)
3. Heavy rain (≥ 2.5 mm/5 min) with time to spare → **WAIT**
4. Light rain → **LEAVE NOW** if within 5.5 min, else **WAIT** under cover
5. Dry but rain forecast → **LEAVE NOW** if within 15 min, else **NO RUSH**
6. Dry, bus within 5.5 min → **LEAVE NOW**
7. Otherwise → **NO RUSH**

`recommendJourney` — whole trip. Same verdicts, but weighed against **exposure** (the walks plus
the wait, not the sheltered ride) and your deadline: a blown deadline or an unreachable bus forces
**RUN**; heavy rain only earns a **WAIT** when you have slack to spend.

## States

- **Loading** — shimmer skeletons; refreshes say "refreshing…" rather than blanking the screen.
- **Error** — unknown stop code, no stop within walking range, or no route found, each with its
  own message.
- **Last updated** — relative timestamp, auto-refreshed every 30 s on the stop tab, with a 1 s
  tick so ETAs count down instead of freezing.
- **Sample data** — any feed that fails, times out (10 s) or returns an unexpected shape falls
  back to bundled data from `src/lib/sampleData.ts` behind an amber banner naming what failed.

## Layout

```
src/
  App.tsx                 tabs + shared stop list
  lib/api.ts              stops, arrivals, rain, forecast + sample fallback
  lib/network.ts          service index, direct and one-transfer search
  lib/journey.ts          speed model, door-to-door timing, deadlines
  lib/recommend.ts        both decision functions
  lib/polyline.ts         Google polyline decoder
  lib/geo.ts              haversine, nearest-of
  components/             TripPlanner, StopView, JourneyCard, RouteMap,
                          PlacePicker, VerdictCard, ArrivalsList, WeatherPanel
```

The stop tab defaults to `07369` (Aft Kallang Bahru, Lavender St) — the closest stop to CT Hub at
2 Kallang Avenue, about 120 m away. Your last stop and tab are remembered in `localStorage`.
