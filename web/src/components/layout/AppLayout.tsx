/**
 * AppLayout — persistent shell for all protected pages.
 *
 * Structure:
 *   ┌──────────┬─────────────────────────────────┐
 *   │          │ TopBar                          │
 *   │ Sidebar  ├─────────────────────────────────┤
 *   │          │ <Outlet /> (page content)       │
 *   └──────────┴─────────────────────────────────┘
 *
 * Also owns the WebSocket connection for the authenticated session via
 * useGameSocket — the hook connects on mount and disconnects on unmount.
 */

import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { useGameSocket } from '@/hooks/useGameSocket';

export function AppLayout() {
  useGameSocket();

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--color-background)] text-[var(--color-foreground)]">
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <TopBar />
        <main className="flex-1 overflow-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
