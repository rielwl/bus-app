import { formatClock, formatEta } from '../lib/format';
import { formatDuration } from '../lib/journey';
import type { Deadline, TimedJourney } from '../lib/journey';
import type { BusStop, Place } from '../lib/types';
import { RouteMap } from './RouteMap';

interface Props {
  journey: TimedJourney;
  deadline: Deadline | null;
  stops: Map<string, BusStop>;
  shapes: Map<string, string[]>;
  from: Place;
  to: Place;
  expanded: boolean;
  onToggle: () => void;
  rank: number;
}

const stopName = (stops: Map<string, BusStop>, code: string) => stops.get(code)?.name ?? code;

export function JourneyCard({
  journey,
  deadline,
  stops,
  shapes,
  from,
  to,
  expanded,
  onToggle,
  rank,
}: Props) {
  const { candidate } = journey;
  const services = candidate.rides.map((r) => r.service);

  return (
    <article className={expanded ? 'card journey open' : 'card journey'}>
      <button className="journey-head" onClick={onToggle} aria-expanded={expanded}>
        <div className="journey-line">
          <span className="walk-chip" title="Walk">
            🚶 {formatDuration(journey.walkToBoardS)}
          </span>
          {candidate.rides.map((r, i) => (
            <span key={i} className="bus-chip">
              {r.service}
            </span>
          ))}
          <span className="walk-chip" title="Walk">
            🚶 {formatDuration(journey.walkFromAlightS)}
          </span>
        </div>

        <div className="journey-times">
          <strong>{formatDuration(journey.totalS)}</strong>
          <span className="arrive">arrive {formatClock(journey.arriveAt.toISOString())}</span>
        </div>
      </button>

      <div className="journey-sub">
        {journey.boardEtaS !== null ? (
          <span className="flag live">
            Catch bus {services[0]} in {formatEta(journey.boardEtaS)}
          </span>
        ) : (
          <span className="flag warn">
            {journey.missedFirstBus
              ? `Next bus ${services[0]} is too soon to reach`
              : `No live time for bus ${services[0]}`}
          </span>
        )}
        {journey.boardEtaS !== null && journey.firstBusEtaS !== journey.boardEtaS && (
          <span className="flag warn">
            one at {formatEta(journey.firstBusEtaS!)} is too soon to reach
          </span>
        )}
        {rank === 0 && <span className="flag best">Fastest</span>}
        {candidate.rides.length > 1 && <span className="flag">1 transfer</span>}
        {deadline && (
          <span className={deadline.onTime ? 'flag ok' : 'flag late'}>
            {deadline.onTime
              ? `${formatDuration(deadline.slackS)} to spare`
              : `${formatDuration(-deadline.slackS)} late`}
          </span>
        )}
      </div>

      {expanded && (
        <div className="journey-detail">
          <RouteMap candidate={candidate} stops={stops} shapes={shapes} from={from} to={to} />

          <ol className="legs">
            <li className="leg leg-walk">
              <span className="leg-icon">🚶</span>
              <span className="leg-text">
                Walk {formatDuration(journey.walkToBoardS)} from {from.label} to{' '}
                <strong>{stopName(stops, candidate.rides[0].board)}</strong> (
                {candidate.rides[0].board})
              </span>
            </li>

            <li className="leg leg-wait">
              <span className="leg-icon">⏱</span>
              <span className="leg-text">
                Wait {formatDuration(journey.waitS)} at the stop
                {journey.live ? '' : ' (estimated — no live arrival)'}
              </span>
            </li>

            {candidate.rides.map((ride, i) => (
              <li key={i} className="leg leg-bus">
                <span className="leg-icon">🚌</span>
                <span className="leg-text">
                  <strong>Bus {ride.service}</strong> · {ride.stopCount} stop
                  {ride.stopCount === 1 ? '' : 's'} · {ride.km.toFixed(1)} km ·{' '}
                  {formatDuration(
                    Math.round((journey.rideS * ride.km) / Math.max(0.01, candidate.rides.reduce((s, r) => s + r.km, 0))),
                  )}
                  <br />
                  <span className="leg-sub">
                    {stopName(stops, ride.board)} → {stopName(stops, ride.alight)}
                  </span>
                </span>
              </li>
            ))}

            {journey.transferS > 0 && (
              <li className="leg leg-wait">
                <span className="leg-icon">🔁</span>
                <span className="leg-text">
                  Change buses · about {formatDuration(journey.transferS)} (estimated)
                </span>
              </li>
            )}

            <li className="leg leg-walk">
              <span className="leg-icon">🚶</span>
              <span className="leg-text">
                Walk {formatDuration(journey.walkFromAlightS)} from{' '}
                <strong>{stopName(stops, candidate.rides[candidate.rides.length - 1].alight)}</strong>{' '}
                to {to.label}
              </span>
            </li>
          </ol>

          <p className="muted small">
            Outdoors for about {formatDuration(journey.exposedS)} of this trip. Ride times are
            estimated from route distance and stop count — only the first bus&rsquo;s wait is live.
          </p>
        </div>
      )}
    </article>
  );
}
