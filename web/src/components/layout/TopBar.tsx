/**
 * TopBar — fixed top bar (full width minus sidebar).
 *
 * Contains:
 *   - ResourceBar (Phase 7.3 will query live data; stub for now)
 *   - WebSocket status indicator
 */

import { Wifi, WifiOff } from 'lucide-react';
import { useGameStore } from '@/store/game.store';
import { cn } from '@/lib/utils';

function SocketIndicator() {
  const wsConnected = useGameStore((s) => s.wsConnected);

  return (
    <div
      className={cn(
        'flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium',
        wsConnected
          ? 'text-[var(--color-success)]'
          : 'text-[var(--color-muted-foreground)]',
      )}
      title={wsConnected ? 'WebSocket: connected' : 'WebSocket: disconnected'}
    >
      {wsConnected ? (
        <Wifi className="h-3 w-3" />
      ) : (
        <WifiOff className="h-3 w-3" />
      )}
      <span>{wsConnected ? 'Connected' : 'Disconnected'}</span>
    </div>
  );
}

/** Stub — replaced with live data in Phase 7.3 */
function ResourceBar() {
  return (
    <div className="flex items-center gap-4 text-xs text-[var(--color-muted-foreground)]">
      <span>Food: —</span>
      <span>Wood: —</span>
      <span>Stone: —</span>
      <span>Iron: —</span>
      <span>Gold: —</span>
    </div>
  );
}

export function TopBar() {
  return (
    <header className="flex h-14 items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-card)] px-4">
      <ResourceBar />
      <SocketIndicator />
    </header>
  );
}
