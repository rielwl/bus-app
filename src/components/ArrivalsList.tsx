import { LOAD_LABEL, TYPE_LABEL, formatClock, formatEta } from '../lib/format';
import type { BusStop, ServiceArrivals } from '../lib/types';

interface Props {
  services: ServiceArrivals[];
  stop: BusStop;
}

function loadClass(load: string): string {
  if (load === 'SEA') return 'load seats';
  if (load === 'SDA') return 'load standing';
  if (load === 'LSD') return 'load packed';
  return 'load';
}

export function ArrivalsList({ services, stop }: Props) {
  const running = services.filter((s) => s.next);

  return (
    <section className="card">
      <h2>
        Buses at {stop.code}
        <span className="count">{running.length} service{running.length === 1 ? '' : 's'}</span>
      </h2>

      {running.length === 0 ? (
        <p className="muted">
          Nothing is arriving right now. This stop may be closed for the night, or the operator is
          not reporting.
        </p>
      ) : (
        <ul className="arrivals">
          {running.map((s) => (
            <li key={s.no}>
              <span className="svc">{s.no}</span>
              <span className="svc-meta">
                {s.next && (
                  <span className={loadClass(s.next.load)}>
                    {LOAD_LABEL[s.next.load] ?? 'Unknown load'}
                  </span>
                )}
                {s.next?.type && <span className="deck">{TYPE_LABEL[s.next.type] ?? s.next.type}</span>}
                {s.next?.feature === 'WAB' && <span className="wab" title="Wheelchair accessible">♿</span>}
              </span>
              <span className="times">
                <strong className={s.next!.etaSeconds <= 150 ? 'eta soon' : 'eta'}>
                  {formatEta(s.next!.etaSeconds)}
                </strong>
                <span className="then">
                  {s.subsequent ? `then ${formatEta(s.subsequent.etaSeconds)}` : 'no later bus'}
                </span>
                <span className="clock">{formatClock(s.next!.time)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
