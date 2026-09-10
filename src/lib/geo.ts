/** Great-circle distance in kilometres. */
export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** The item nearest `origin`, or null for an empty list. */
export function nearest<T extends { lat: number; lng: number }>(
  origin: { lat: number; lng: number },
  items: T[],
): (T & { distanceKm: number }) | null {
  let best: (T & { distanceKm: number }) | null = null;
  for (const item of items) {
    const d = distanceKm(origin, item);
    if (!best || d < best.distanceKm) best = { ...item, distanceKm: d };
  }
  return best;
}
