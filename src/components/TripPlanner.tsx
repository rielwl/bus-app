import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchArrivals, fetchForecast, fetchRainfall, rainMmNearby } from '../lib/api';
import { fetchNetwork, fetchRouteShapes, planRoutes, stopsNear, MAX_WALK_KM } from '../lib/network';
import type { BusNetwork } from '../lib/network';
import { checkDeadline, formatDuration, parseTargetTime, timeJourney } from '../lib/journey';
import type { Deadline, TimedJourney } from '../lib/journey';
import { recommendJourney } from '../lib/recommend';
import { formatAgo, formatClock } from '../lib/format';
import type { BusStop, Forecast, Place, RainNow, Recommendation } from '../lib/types';
import { PlacePicker } from './PlacePicker';
import { JourneyCard } from './JourneyCard';
import { WeatherPanel } from './WeatherPanel';

interface Props {
  stops: Map<string, BusStop> | null;
}

interface Result {
  journeys: TimedJourney[];
  deadlines: (Deadline | null)[];
  advice: Recommendation;
  rain: RainNow;
  rainMm: number;
  forecast: Forecast;
  destForecast: Forecast;
  from: Place;
  to: Place;
  fetchedAt: Date;
  sampleParts: string[];
}

const VERDICT_SLUG: Record<string, string> = {
  RUN: 'run',
  'LEAVE NOW': 'leave',
  'NO RUSH': 'norush',
  WAIT: 'wait',
};

export function TripPlanner({ stops }: Props) {
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [arriveBy, setArriveBy] = useState('');
  const [net, setNet] = useState<BusNetwork | null>(null);
  const [shapes, setShapes] = useState<Map<string, string[]>>(new Map());
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(0);
  const [, setTick] = useState(0);
  const runId = useRef(0);

  // The route network is ~400 KB, so it loads once when this tab first opens.
  useEffect(() => {
    let live = true;
    fetchNetwork().then((res) => live && setNet(res.value));
    fetchRouteShapes().then((s) => live && setShapes(s));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const plan = useCallback(async () => {
    if (!stops || !net || !from || !to) return;
    const id = ++runId.current;
    setLoading(true);
    setError(null);

    const originStops = stopsNear(from, stops);
    const destStops = stopsNear(to, stops);
    if (originStops.length === 0 || destStops.length === 0) {
      if (id === runId.current) {
        setError(
          `No bus stop within ${MAX_WALK_KM * 1000} m of ${
            originStops.length === 0 ? 'your starting point' : 'your destination'
          }. Try a nearby landmark.`,
        );
        setResult(null);
        setLoading(false);
      }
      return;
    }

    const candidates = planRoutes(net, stops, originStops, destStops);
    if (candidates.length === 0) {
      if (id === runId.current) {
        setError(
          'No direct or single-transfer bus route found between those points. Two changes or a train may be needed.',
        );
        setResult(null);
        setLoading(false);
      }
      return;
    }

    // Live arrivals only for the boarding stops we actually offer.
    const boardStops = [...new Set(candidates.map((c) => c.rides[0].board))];
    const [arrivalResults, rain, forecast, destForecast] = await Promise.all([
      Promise.all(boardStops.map((code) => fetchArrivals(code))),
      fetchRainfall(from),
      fetchForecast(from),
      fetchForecast(to),
    ]);
    if (id !== runId.current) return;

    const arrivalsByStop = new Map(boardStops.map((code, i) => [code, arrivalResults[i].value]));
    const now = new Date();
    const journeys = candidates
      .map((c) => timeJourney(c, arrivalsByStop.get(c.rides[0].board), now))
      .sort((a, b) => a.arriveAt.getTime() - b.arriveAt.getTime());

    const target = parseTargetTime(arriveBy, now);
    const deadlines = journeys.map((j) => (target ? checkDeadline(j, target) : null));

    const best = journeys[0];
    const rainMm = rainMmNearby(rain.value);
    const advice = recommendJourney({
      etaSeconds: best.boardEtaS,
      walkSeconds: best.walkToBoardS,
      missedFirstBus: best.missedFirstBus,
      service: best.candidate.rides[0].service,
      rainMm,
      forecastText: forecast.value.text,
      slackSeconds: deadlines[0]?.slackS ?? null,
      exposedSeconds: best.exposedS,
    });

    const sampleParts = [
      ...(arrivalResults.some((r) => r.fromSample) ? ['bus arrivals'] : []),
      ...(rain.fromSample ? ['rainfall'] : []),
      ...(forecast.fromSample ? ['forecast'] : []),
    ];

    setResult({
      journeys,
      deadlines,
      advice,
      rain: rain.value,
      rainMm,
      forecast: forecast.value,
      destForecast: destForecast.value,
      from,
      to,
      fetchedAt: now,
      sampleParts,
    });
    setExpanded(0);
    setLoading(false);
  }, [stops, net, from, to, arriveBy]);

  const swap = () => {
    setFrom(to);
    setTo(from);
  };

  const ready = !!stops && !!net && !!from && !!to;
  const targetPreview = useMemo(() => parseTargetTime(arriveBy), [arriveBy]);

  return (
    <div className="stack">
      <section className="card planner">
        <div className="rail">
          <PlacePicker
            id="from"
            label="From"
            tone="origin"
            placeholder="Stop name, road or code"
            value={from}
            stops={stops}
            onPick={setFrom}
            allowGeolocation
          />
          <button className="swap" onClick={swap} title="Swap" aria-label="Swap origin and destination">
            ⇅
          </button>
          <PlacePicker
            id="to"
            label="To"
            tone="dest"
            placeholder="Where are you heading?"
            value={to}
            stops={stops}
            onPick={setTo}
          />
        </div>

        <div className="arrive-row">
          <label htmlFor="arriveBy">Reach there by</label>
          <input
            id="arriveBy"
            type="time"
            value={arriveBy}
            onChange={(e) => setArriveBy(e.target.value)}
          />
          {arriveBy && (
            <button className="linkish" onClick={() => setArriveBy('')}>
              clear
            </button>
          )}
        </div>
        {targetPreview && (
          <p className="muted small">
            Deadline {formatClock(targetPreview.toISOString())}
            {targetPreview.getDate() !== new Date().getDate() ? ' tomorrow' : ''}.
          </p>
        )}

        <button className="primary wide" onClick={() => void plan()} disabled={!ready || loading}>
          {!net ? 'Loading bus network…' : loading ? 'Finding routes…' : 'Find routes'}
        </button>
      </section>

      {error && (
        <div className="card error" role="alert">
          <strong>No route</strong>
          <p>{error}</p>
        </div>
      )}

      {loading && !result && (
        <div className="card skeleton-card" aria-busy="true">
          <div className="skeleton bar-lg" />
          <div className="skeleton bar-md" />
          <div className="skeleton bar-sm" />
          <p className="muted">Checking routes, buses and skies…</p>
        </div>
      )}

      {result && (
        <>
          <section
            className={`card verdict v-${VERDICT_SLUG[result.advice.verdict]}`}
            aria-live="polite"
          >
            <p className="verdict-stop">
              {result.from.label} → {result.to.label}
            </p>
            <p className="verdict-word">{result.advice.verdict}</p>
            <p className="verdict-headline">{result.advice.headline}</p>
            <p className="verdict-reason">{result.advice.reason}</p>
            {result.deadlines[0] && (
              <p className="verdict-eta">
                Leave by <strong>{formatClock(result.deadlines[0].leaveBy.toISOString())}</strong> to
                arrive by {formatClock(result.deadlines[0].target.toISOString())} · best trip lands{' '}
                {formatClock(result.journeys[0].arriveAt.toISOString())}
              </p>
            )}
            {!result.deadlines[0] && (
              <p className="verdict-eta">
                Door to door <strong>{formatDuration(result.journeys[0].totalS)}</strong> · arrive
                about {formatClock(result.journeys[0].arriveAt.toISOString())}
              </p>
            )}
          </section>

          {result.sampleParts.length > 0 && (
            <div className="card notice" role="status">
              <strong>Showing sample data</strong>
              <p>Live {result.sampleParts.join(', ')} unavailable — bundled demo data stood in.</p>
            </div>
          )}

          <section className="card">
            <h2>
              Routes
              <span className="count">{result.journeys.length} option{result.journeys.length === 1 ? '' : 's'}</span>
            </h2>
            <div className="journeys">
              {result.journeys.map((j, i) => (
                <JourneyCard
                  key={i}
                  rank={i}
                  journey={j}
                  deadline={result.deadlines[i]}
                  stops={stops!}
                  shapes={shapes}
                  from={result.from}
                  to={result.to}
                  expanded={expanded === i}
                  onToggle={() => setExpanded(expanded === i ? -1 : i)}
                />
              ))}
            </div>
          </section>

          <WeatherPanel rain={result.rain} forecast={result.forecast} rainMm={result.rainMm} />

          {result.destForecast.area !== result.forecast.area && (
            <div className="card">
              <h2>At the other end</h2>
              <p className="muted">
                {result.destForecast.area}: <strong>{result.destForecast.text}</strong> for the next
                two hours.
              </p>
            </div>
          )}

          <footer className="footer">
            <span>Updated {formatAgo(result.fetchedAt)}</span>
            <button className="retry" onClick={() => void plan()}>
              Refresh
            </button>
          </footer>
        </>
      )}
    </div>
  );
}
