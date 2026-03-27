import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth.store';

interface LocationState {
  city?: {
    id: string;
    name: string;
    coordX: number;
    coordY: number;
    isCapital: boolean;
  };
}

const QUICK_TIPS = [
  {
    title: 'Build your economy first',
    body: 'Head to the Queue page and upgrade your Farm, Sawmill, Quarry, and Mine. Higher buildings produce more resources per tick.',
  },
  {
    title: 'Watch the World Map',
    body: 'Your city appears as a yellow-bordered cell on the map. Barbarian camps (orange dots) are easy early targets for loot.',
  },
  {
    title: 'Train units when ready',
    body: 'Once your Barracks is built, visit the Army page to train soldiers and send marches against barbarian camps.',
  },
  {
    title: 'The game is headless-first',
    body: 'Every action you can take in the UI is also available via the REST API — great for scripting and automation.',
  },
];

export default function OnboardingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const username = useAuthStore((s) => s.username);
  const state = location.state as LocationState | undefined;
  const city = state?.city;

  useEffect(() => {
    if (!city) {
      void navigate('/dashboard', { replace: true });
    }
  }, [city, navigate]);

  if (!city) return null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--color-background)] px-4">
      <div className="w-full max-w-lg rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-8 shadow-2xl">
        {/* Header */}
        <div className="mb-6 text-center">
          <div className="mb-3 text-4xl">🏰</div>
          <h1 className="text-2xl font-bold text-[var(--color-foreground)]">
            Welcome to Legacy Age{username ? `, ${username}` : ''}!
          </h1>
          <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">
            Your empire starts now.
          </p>
        </div>

        {/* City info card */}
        {city && (
          <div className="mb-6 rounded-lg border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/10 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-primary)]">
              Your Starter City
            </p>
            <p className="mt-1 text-lg font-bold text-[var(--color-foreground)]">{city.name}</p>
            <p className="text-sm text-[var(--color-muted-foreground)]">
              Located at ({city.coordX}, {city.coordY}) — near the world center
            </p>
            <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
              Starter resources: 500 Food · 500 Wood · 300 Stone · 200 Iron
            </p>
            <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
              Starter buildings: Farm · Sawmill · Quarry · Mine (all Level 1)
            </p>
          </div>
        )}

        {/* Tips */}
        <div className="mb-6 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted-foreground)]">
            Getting started
          </p>
          {QUICK_TIPS.map((tip) => (
            <div
              key={tip.title}
              className="rounded-md border border-[var(--color-border)] p-3"
            >
              <p className="text-sm font-medium text-[var(--color-foreground)]">{tip.title}</p>
              <p className="mt-0.5 text-xs text-[var(--color-muted-foreground)]">{tip.body}</p>
            </div>
          ))}
        </div>

        {/* CTA buttons */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => { void navigate('/queue'); }}
            className="flex-1 rounded-md bg-[var(--color-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-primary-foreground)] transition-opacity hover:opacity-90"
          >
            Start Building →
          </button>
          <button
            type="button"
            onClick={() => { void navigate('/map'); }}
            className="flex-1 rounded-md border border-[var(--color-border)] px-4 py-2.5 text-sm font-medium text-[var(--color-foreground)] transition-colors hover:bg-[var(--color-muted)]"
          >
            View World Map
          </button>
          <button
            type="button"
            onClick={() => { void navigate('/dashboard'); }}
            className="flex-1 rounded-md border border-[var(--color-border)] px-4 py-2.5 text-sm font-medium text-[var(--color-muted-foreground)] transition-colors hover:bg-[var(--color-muted)]"
          >
            Go to Dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
