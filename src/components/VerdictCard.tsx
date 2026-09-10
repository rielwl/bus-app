import { formatEta } from '../lib/format';
import type { BusStop, Recommendation } from '../lib/types';

const SLUG: Record<Recommendation['verdict'], string> = {
  RUN: 'run',
  'LEAVE NOW': 'leave',
  'NO RUSH': 'norush',
  WAIT: 'wait',
};

interface Props {
  advice: Recommendation;
  stop: BusStop;
  etaSeconds: number | null;
}

export function VerdictCard({ advice, stop, etaSeconds }: Props) {
  return (
    <section className={`card verdict v-${SLUG[advice.verdict]}`} aria-live="polite">
      <p className="verdict-stop">
        {stop.name} · {stop.road} · {stop.code}
      </p>
      <p className="verdict-word">{advice.verdict}</p>
      <p className="verdict-headline">{advice.headline}</p>
      <p className="verdict-reason">{advice.reason}</p>
      {etaSeconds !== null && (
        <p className="verdict-eta">
          Next boardable bus: <strong>{formatEta(etaSeconds)}</strong>
        </p>
      )}
    </section>
  );
}
