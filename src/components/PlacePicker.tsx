import { useEffect, useMemo, useRef, useState } from 'react';
import type { BusStop, Place } from '../lib/types';

interface Props {
  id: string;
  label: string;
  /** Dot colour in the from/to rail: 'origin' or 'dest'. */
  tone: 'origin' | 'dest';
  placeholder: string;
  value: Place | null;
  stops: Map<string, BusStop> | null;
  onPick: (place: Place | null) => void;
  /** Offer a "use my location" button (origin only). */
  allowGeolocation?: boolean;
}

function search(stops: Map<string, BusStop>, query: string, limit = 8): BusStop[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const starts: BusStop[] = [];
  const contains: BusStop[] = [];
  for (const stop of stops.values()) {
    if (stop.code.startsWith(q) || stop.name.toLowerCase().startsWith(q)) {
      starts.push(stop);
    } else if (
      stop.name.toLowerCase().includes(q) ||
      stop.road.toLowerCase().includes(q)
    ) {
      contains.push(stop);
    }
    if (starts.length >= limit) break;
  }
  return [...starts, ...contains].slice(0, limit);
}

export function PlacePicker({
  id,
  label,
  tone,
  placeholder,
  value,
  stops,
  onPick,
  allowGeolocation,
}: Props) {
  const [text, setText] = useState(value?.label ?? '');
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Keep the field in step when the parent swaps the place (e.g. the swap button).
  useEffect(() => {
    setText(value?.label ?? '');
  }, [value]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const results = useMemo(() => (stops ? search(stops, text) : []), [stops, text]);

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setGeoError('This browser cannot share a location.');
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onPick({
          kind: 'here',
          label: 'My location',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setOpen(false);
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied — search for a stop instead.'
            : 'Could not get a location fix.',
        );
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  return (
    <div className="picker" ref={box}>
      <span className={`pin pin-${tone}`} aria-hidden="true" />
      <div className="picker-body">
        <label htmlFor={id}>{label}</label>
        <div className="picker-row">
          <input
            id={id}
            autoComplete="off"
            placeholder={placeholder}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setOpen(true);
              if (value) onPick(null);
            }}
            onFocus={() => setOpen(true)}
            disabled={!stops}
          />
          {allowGeolocation && (
            <button
              type="button"
              className="geo"
              onClick={useMyLocation}
              disabled={locating}
              title="Use my location"
              aria-label="Use my location"
            >
              {locating ? '…' : '◎'}
            </button>
          )}
        </div>

        {geoError && <p className="picker-error">{geoError}</p>}

        {open && results.length > 0 && (
          <ul className="picker-results">
            {results.map((s) => (
              <li key={s.code}>
                <button
                  type="button"
                  onClick={() => {
                    onPick({ kind: 'stop', label: s.name, code: s.code, lat: s.lat, lng: s.lng });
                    setText(s.name);
                    setOpen(false);
                  }}
                >
                  <span className="res-name">{s.name}</span>
                  <span className="res-meta">
                    {s.road} · {s.code}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
