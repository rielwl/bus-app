import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchArrivals,
  fetchForecast,
  fetchRainfall,
  fetchStops,
  rainMmNearby,
  soonestBoardable,
} from './lib/api';
import type { Sourced } from './lib/api';
import { recommend } from './lib/recommend';
import { formatAgo } from './lib/format';
import type { BusStop, Forecast, RainNow, ServiceArrivals } from './lib/types';
import { VerdictCard } from './components/VerdictCard';
import { ArrivalsList } from './components/ArrivalsList';
import { WeatherPanel } from './components/WeatherPanel';
import { StopSearch } from './components/StopSearch';

/** Aft Kallang Bahru on Lavender St - the stop closest to CT Hub. */
const DEFAULT_STOP = '07369';
const STORAGE_KEY = 'ct-hub:last-stop';
const AUTO_REFRESH_MS = 30_000;

interface Snapshot {
  stop: BusStop;
  services: ServiceArrivals[];
  rain: RainNow;
  forecast: Forecast;
  fetchedAt: Date;
  sampleParts: string[];
}

function readStoredStop(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? DEFAULT_STOP;
  } catch {
    return DEFAULT_STOP;
  }
}

export default function App() {
  const [input, setInput] = useState(readStoredStop);
  const [query, setQuery] = useState(readStoredStop);
  const [stops, setStops] = useState<Map<string, BusStop> | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const requestId = useRef(0);

  // Stop list is static; load it once.
  useEffect(() => {
    let live = true;
    fetchStops().then((res) => {
      if (live) setStops(res.value);
    });
    return () => {
      live = false;
    };
  }, []);

  const load = useCallback(
    async (code: string, stopIndex: Map<string, BusStop>) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);

      const stop = stopIndex.get(code);
      if (!stop) {
        if (id === requestId.current) {
          setError(`No bus stop with code ${code}. Singapore stop codes are 5 digits.`);
          setSnapshot(null);
          setLoading(false);
        }
        return;
      }

      const [arrivals, rain, forecast] = await Promise.all([
        fetchArrivals(code),
        fetchRainfall(stop),
        fetchForecast(stop),
      ]);
      if (id !== requestId.current) return;

      const sampleParts = (
        [
          [arrivals, 'bus arrivals'],
          [rain, 'rainfall'],
          [forecast, 'forecast'],
        ] as [Sourced<unknown>, string][]
      )
        .filter(([r]) => r.fromSample)
        .map(([r, label]) => `${label} (${r.error})`);

      setSnapshot({
        stop,
        services: arrivals.value,
        rain: rain.value,
        forecast: forecast.value,
        fetchedAt: new Date(),
        sampleParts,
      });
      setLoading(false);
    },
    [],
  );

  useEffect(() => {
    if (!stops) return;
    void load(query, stops);
  }, [query, stops, load]);

  // Periodic refresh, plus a 1s clock so countdowns stay honest between fetches.
  useEffect(() => {
    if (!stops) return;
    const refresh = setInterval(() => void load(query, stops), AUTO_REFRESH_MS);
    return () => clearInterval(refresh);
  }, [query, stops, load]);

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const submit = (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) return;
    try {
      localStorage.setItem(STORAGE_KEY, trimmed);
    } catch {
      /* private mode - not worth surfacing */
    }
    setInput(trimmed);
    setQuery(trimmed);
  };

  /** Seconds elapsed since the snapshot, so ETAs count down live. */
  const drift = snapshot ? Math.floor((Date.now() - snapshot.fetchedAt.getTime()) / 1000) : 0;

  const live = useMemo(() => {
    if (!snapshot) return null;
    const services = snapshot.services.map((s) => ({
      ...s,
      next: s.next ? { ...s.next, etaSeconds: s.next.etaSeconds - drift } : null,
      subsequent: s.subsequent
        ? { ...s.subsequent, etaSeconds: s.subsequent.etaSeconds - drift }
        : null,
    }));
    const soonest = soonestBoardable(services);
    const rainMm = rainMmNearby(snapshot.rain);
    return {
      services,
      soonest,
      rainMm,
      advice: recommend({
        etaSeconds: soonest?.etaSeconds ?? null,
        service: soonest?.service ?? null,
        rainMm,
        forecastText: snapshot.forecast.text,
      }),
    };
    // `tick` fires every second and is what drives this recompute; `drift` is
    // recalculated on each render, so it deliberately stays out of the deps.
  }, [snapshot, tick]);

  const suggestions = useMemo(() => {
    if (!stops) return [];
    const q = input.trim().toLowerCase();
    if (q.length < 2) return [];
    const out: BusStop[] = [];
    for (const stop of stops.values()) {
      if (
        stop.code.startsWith(q) ||
        stop.name.toLowerCase().includes(q) ||
        stop.road.toLowerCase().includes(q)
      ) {
        out.push(stop);
        if (out.length === 6) break;
      }
    }
    return out;
  }, [stops, input]);

  return (
    <div className="app">
      <header className="header">
        <h1>Escape from CT Hub</h1>
        <p className="tagline">Run for it, or stay dry? Ask before you step outside.</p>
      </header>

      <StopSearch
        value={input}
        onChange={setInput}
        onSubmit={submit}
        suggestions={suggestions}
        activeCode={snapshot?.stop.code ?? null}
        disabled={!stops}
      />

      {error && (
        <div className="card error" role="alert">
          <strong>Could not load that stop.</strong>
          <p>{error}</p>
          <button className="retry" onClick={() => stops && void load(query, stops)}>
            Try again
          </button>
        </div>
      )}

      {loading && !snapshot && !error && (
        <div className="card skeleton-card" aria-busy="true">
          <div className="skeleton bar-lg" />
          <div className="skeleton bar-md" />
          <div className="skeleton bar-sm" />
          <p className="muted">Checking buses and skies…</p>
        </div>
      )}

      {snapshot && live && (
        <main className="stack">
          <VerdictCard
            advice={live.advice}
            stop={snapshot.stop}
            etaSeconds={live.soonest?.etaSeconds ?? null}
          />

          {snapshot.sampleParts.length > 0 && (
            <div className="card notice" role="status">
              <strong>Showing sample data</strong>
              <p>
                Live {snapshot.sampleParts.join(', ')} unavailable — bundled demo data is standing
                in so the app still works.
              </p>
            </div>
          )}

          <ArrivalsList services={live.services} stop={snapshot.stop} />

          <WeatherPanel rain={snapshot.rain} forecast={snapshot.forecast} rainMm={live.rainMm} />

          <footer className="footer">
            <span>
              Updated {formatAgo(snapshot.fetchedAt)}
              {loading ? ' · refreshing…' : ''}
            </span>
            <button className="retry" onClick={() => stops && void load(query, stops)}>
              Refresh
            </button>
          </footer>
        </main>
      )}
    </div>
  );
}
