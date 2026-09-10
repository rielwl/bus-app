import { useMemo } from 'react';
import { distanceKm } from '../lib/geo';
import { decodePolyline } from '../lib/polyline';
import type { RouteCandidate } from '../lib/network';
import type { BusStop, LatLng, Place } from '../lib/types';

const WIDTH = 520;
const HEIGHT = 280;
const PAD = 26;

interface Props {
  candidate: RouteCandidate;
  stops: Map<string, BusStop>;
  /** Service number -> encoded polyline per direction. Empty until loaded. */
  shapes: Map<string, string[]>;
  from: Place;
  to: Place;
}

/** Index of the polyline vertex closest to a point. */
function nearestIndex(line: [number, number][], at: LatLng): number {
  let best = 0;
  let bestKm = Infinity;
  for (let i = 0; i < line.length; i++) {
    const km = distanceKm(at, { lat: line[i][0], lng: line[i][1] });
    if (km < bestKm) {
      bestKm = km;
      best = i;
    }
  }
  return best;
}

/**
 * The stretch of a service's road geometry between two stops. The published
 * polyline is simplified, so the endpoints are matched by proximity rather
 * than identity; the stop coordinates are appended so the drawn line always
 * meets the markers.
 */
function shapeBetween(
  encoded: string | undefined,
  board: BusStop,
  alight: BusStop,
): LatLng[] {
  if (!encoded) return [board, alight];
  const line = decodePolyline(encoded);
  if (line.length < 2) return [board, alight];
  const i = nearestIndex(line, board);
  const j = nearestIndex(line, alight);
  if (i === j) return [board, alight];
  const slice = i < j ? line.slice(i, j + 1) : line.slice(j, i + 1).reverse();
  return [board, ...slice.map(([lat, lng]) => ({ lat, lng })), alight];
}

export function RouteMap({ candidate, stops, shapes, from, to }: Props) {
  const model = useMemo(() => {
    const first = stops.get(candidate.rides[0].board);
    const last = stops.get(candidate.rides[candidate.rides.length - 1].alight);
    if (!first || !last) return null;

    const rideLines = candidate.rides.map((ride) => {
      const board = stops.get(ride.board);
      const alight = stops.get(ride.alight);
      if (!board || !alight) return [];
      return shapeBetween(shapes.get(ride.service)?.[ride.dir], board, alight);
    });

    const walkStart: LatLng[] = [from, first];
    const walkEnd: LatLng[] = [last, to];
    const transfers = candidate.rides.slice(0, -1).map((r) => stops.get(r.alight)).filter(Boolean);

    const all: LatLng[] = [...rideLines.flat(), ...walkStart, ...walkEnd];
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const p of all) {
      minLat = Math.min(minLat, p.lat);
      maxLat = Math.max(maxLat, p.lat);
      minLng = Math.min(minLng, p.lng);
      maxLng = Math.max(maxLng, p.lng);
    }

    // Equirectangular projection. Longitude degrees shrink with latitude, so
    // scaling by cos(lat) keeps the route's real shape instead of stretching it.
    const midLat = ((minLat + maxLat) / 2) * (Math.PI / 180);
    const kx = Math.cos(midLat);
    const spanX = Math.max((maxLng - minLng) * kx, 1e-6);
    const spanY = Math.max(maxLat - minLat, 1e-6);
    const scale = Math.min((WIDTH - PAD * 2) / spanX, (HEIGHT - PAD * 2) / spanY);
    const offX = (WIDTH - spanX * scale) / 2;
    const offY = (HEIGHT - spanY * scale) / 2;

    const project = (p: LatLng): [number, number] => [
      offX + (p.lng - minLng) * kx * scale,
      // SVG y grows downward; latitude grows upward.
      HEIGHT - offY - (p.lat - minLat) * scale,
    ];
    const path = (pts: LatLng[]) =>
      pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${project(p).map((n) => n.toFixed(1)).join(' ')}`).join(' ');

    return {
      ridePaths: rideLines.filter((l) => l.length > 1).map(path),
      walkStartPath: path(walkStart),
      walkEndPath: path(walkEnd),
      origin: project(from),
      dest: project(to),
      board: project(first),
      alight: project(last),
      transfers: transfers.map((s) => project(s!)),
      services: candidate.rides.map((r) => r.service),
    };
  }, [candidate, stops, shapes, from, to]);

  if (!model) return null;

  return (
    <svg
      className="routemap"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`Route from ${from.label} to ${to.label} via bus ${model.services.join(' then ')}`}
    >
      <rect x="0" y="0" width={WIDTH} height={HEIGHT} rx="12" className="rm-bg" />

      <path d={model.walkStartPath} className="rm-walk" />
      <path d={model.walkEndPath} className="rm-walk" />

      {model.ridePaths.map((d, i) => (
        <g key={i}>
          <path d={d} className="rm-ride-halo" />
          <path d={d} className={i === 0 ? 'rm-ride' : 'rm-ride rm-ride-2'} />
        </g>
      ))}

      {model.transfers.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="6" className="rm-transfer" />
      ))}

      <circle cx={model.board[0]} cy={model.board[1]} r="5" className="rm-stop" />
      <circle cx={model.alight[0]} cy={model.alight[1]} r="5" className="rm-stop" />

      <circle cx={model.origin[0]} cy={model.origin[1]} r="7" className="rm-origin" />
      <circle cx={model.dest[0]} cy={model.dest[1]} r="7" className="rm-dest" />
    </svg>
  );
}
