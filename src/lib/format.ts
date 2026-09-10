/** "2 min", "45 s", "arriving", "left" — short enough for a phone row. */
export function formatEta(seconds: number): string {
  if (seconds <= -60) return 'left';
  if (seconds < 30) return 'arriving';
  if (seconds < 90) return `${Math.round(seconds)} s`;
  return `${Math.round(seconds / 60)} min`;
}

export function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatAgo(from: Date, now: Date = new Date()): string {
  const s = Math.max(0, Math.round((now.getTime() - from.getTime()) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.round(m / 60)}h ago`;
}

export const LOAD_LABEL: Record<string, string> = {
  SEA: 'Seats',
  SDA: 'Standing',
  LSD: 'Packed',
};

export const TYPE_LABEL: Record<string, string> = {
  SD: 'Single deck',
  DD: 'Double deck',
  BD: 'Bendy',
};
