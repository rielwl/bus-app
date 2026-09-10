import { useEffect, useState } from 'react';
import { fetchStops } from './lib/api';
import type { BusStop } from './lib/types';
import { StopView } from './components/StopView';
import { TripPlanner } from './components/TripPlanner';

type Tab = 'plan' | 'stop';

const TAB_KEY = 'ct-hub:tab';

function readTab(): Tab {
  try {
    return localStorage.getItem(TAB_KEY) === 'stop' ? 'stop' : 'plan';
  } catch {
    return 'plan';
  }
}

export default function App() {
  const [tab, setTab] = useState<Tab>(readTab);
  const [stops, setStops] = useState<Map<string, BusStop> | null>(null);

  // The stop list is static and shared by both tabs, so it loads once here.
  useEffect(() => {
    let live = true;
    fetchStops().then((res) => {
      if (live) setStops(res.value);
    });
    return () => {
      live = false;
    };
  }, []);

  const pick = (next: Tab) => {
    setTab(next);
    try {
      localStorage.setItem(TAB_KEY, next);
    } catch {
      /* private mode - not worth surfacing */
    }
  };

  return (
    <div className="app">
      <header className="header">
        <h1>Escape from CT Hub</h1>
        <p className="tagline">Plan the trip, then decide: run for it, or stay dry?</p>
      </header>

      <nav className="tabs" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'plan'}
          className={tab === 'plan' ? 'tab active' : 'tab'}
          onClick={() => pick('plan')}
        >
          Plan a trip
        </button>
        <button
          role="tab"
          aria-selected={tab === 'stop'}
          className={tab === 'stop' ? 'tab active' : 'tab'}
          onClick={() => pick('stop')}
        >
          Just this stop
        </button>
      </nav>

      {tab === 'plan' ? <TripPlanner stops={stops} /> : <StopView stops={stops} />}
    </div>
  );
}
