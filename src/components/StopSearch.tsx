import type { BusStop } from '../lib/types';

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (v: string) => void;
  suggestions: BusStop[];
  activeCode: string | null;
  disabled: boolean;
}

export function StopSearch({
  value,
  onChange,
  onSubmit,
  suggestions,
  activeCode,
  disabled,
}: Props) {
  return (
    <section className="card search">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(value);
        }}
      >
        <label htmlFor="stop">Bus stop code</label>
        <div className="search-row">
          <input
            id="stop"
            inputMode="numeric"
            autoComplete="off"
            placeholder="e.g. 60049"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
          />
          <button type="submit" disabled={disabled || !value.trim()}>
            Check
          </button>
        </div>
      </form>

      {suggestions.length > 0 && (
        <ul className="suggestions">
          {suggestions.map((s) => (
            <li key={s.code}>
              <button
                type="button"
                className={s.code === activeCode ? 'chip active' : 'chip'}
                onClick={() => onSubmit(s.code)}
              >
                <span className="chip-code">{s.code}</span>
                <span className="chip-name">
                  {s.name} · {s.road}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
