/**
 * AppLayout — persistent shell for all protected pages.
 *
 * Structure:
 *   ┌──────────┬─────────────────────────────────┐
 *   │          │ TopBar                          │
 *   │ Sidebar  ├─────────────────────────────────┤
 *   │          │ ReconnectBanner (when WS down)  │
 *   │          ├─────────────────────────────────┤
 *   │          │ <Outlet /> (page content)       │
 *   └──────────┴─────────────────────────────────┘
 *
 * Also owns:
 *   - WebSocket connection via useGameSocket
 *   - City initialization: fetches /me/cities on first load and stores cityId
 */

import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { useGameSocket } from '@/hooks/useGameSocket';
import { useCities } from '@/hooks/api.hooks';
import { useAuthStore } from '@/store/auth.store';
import { useGameStore } from '@/store/game.store';

function CityInitializer() {
  const cityId = useAuthStore((s) => s.cityId);
  const setCityId = useAuthStore((s) => s.setCityId);
  const { data: cities } = useCities({ enabled: !cityId });

  useEffect(() => {
    if (!cityId && cities && cities.length > 0) {
      setCityId(cities[0].id);
    }
  }, [cityId, cities, setCityId]);

  return null;
}

function ReconnectBanner() {
  const wsConnected = useGameStore((s) => s.wsConnected);
  if (wsConnected) return null;
  return (
    <div className="bg-yellow-900/40 px-4 py-1.5 text-center text-xs text-yellow-300">
      ⚠ Disconnected — tick events paused. Resource display may be stale. Reconnecting…
    </div>
  );
}

export function AppLayout() {
  useGameSocket();

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--color-background)] text-[var(--color-foreground)]">
      <CityInitializer />
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <TopBar />
        <ReconnectBanner />
        <main className="flex-1 overflow-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
