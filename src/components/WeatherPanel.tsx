import { formatClock } from '../lib/format';
import { HEAVY_RAIN_MM, isWetForecast } from '../lib/recommend';
import type { Forecast, RainNow } from '../lib/types';

interface Props {
  rain: RainNow;
  forecast: Forecast;
  rainMm: number;
}

function rainLabel(mm: number): string {
  if (mm === 0) return 'Dry';
  if (mm >= HEAVY_RAIN_MM) return 'Heavy rain';
  if (mm >= 0.5) return 'Rain';
  return 'Drizzle';
}

export function WeatherPanel({ rain, forecast, rainMm }: Props) {
  const wet = isWetForecast(forecast.text);

  return (
    <section className="card weather">
      <h2>Sky check</h2>

      <div className="weather-grid">
        <div className={rainMm > 0 ? 'tile wet' : 'tile dry'}>
          <span className="tile-label">Rain now</span>
          <span className="tile-value">{rainLabel(rainMm)}</span>
          <span className="tile-sub">
            {rainMm.toFixed(1)} mm in the last 5 min
            {rain.nearest && ` · ${rain.nearest.stationName} (${rain.nearest.distanceKm.toFixed(1)} km)`}
          </span>
        </div>

        <div className={wet ? 'tile wet' : 'tile dry'}>
          <span className="tile-label">Next 2 hours · {forecast.area}</span>
          <span className="tile-value">{forecast.text}</span>
          <span className="tile-sub">
            {forecast.validStart && forecast.validEnd
              ? `${formatClock(forecast.validStart)} – ${formatClock(forecast.validEnd)}`
              : forecast.validText}
          </span>
        </div>
      </div>

      <p className="muted small">
        {rain.wetNearby.length > 0
          ? `${rain.wetNearby.length} station${rain.wetNearby.length === 1 ? '' : 's'} within ${rain.radiusKm} km reporting rain: ${rain.wetNearby
              .slice(0, 3)
              .map((s) => `${s.stationName} ${s.value.toFixed(1)} mm`)
              .join(', ')}`
          : `No rain at any station within ${rain.radiusKm} km.`}{' '}
        Reading taken {formatClock(rain.timestamp)}.
      </p>
    </section>
  );
}
