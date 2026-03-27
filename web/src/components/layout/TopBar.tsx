/**
 * TopBar — fixed top bar (full width minus sidebar).
 *
 * Contains:
 *   - ResourceBar: live resource balances + per-tick rates from useResources
 *   - WebSocket status indicator (green dot or animated spinner)
 */

import { Loader2 } from 'lucide-react';
import { useGameStore } from '@/store/game.store';
import { useAuthStore } from '@/store/auth.store';
import { useResources } from '@/hooks/api.hooks';
import { cn, formatResource } from '@/lib/utils';

const RESOURCE_KEYS = ['food', 'wood', 'stone', 'iron', 'gold'] as const;
const RESOURCE_LABELS: Record<(typeof RESOURCE_KEYS)[number], string> = {
  food: 'Food',
  wood: 'Wood',
  stone: 'Stone',
  iron: 'Iron',
  gold: 'Gold',
};

function ResourceBar() {
  const cityId = useAuthStore((s) => s.cityId);
  const { data, isLoading } = useResources(cityId ?? '');

  if (!cityId || isLoading || !data) {
    return (
      <div className="flex items-center gap-4">
        {RESOURCE_KEYS.map((k) => (
          <div key={k} className="h-3 w-20 animate-pulse rounded bg-[var(--color-muted)]" />
        ))}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-4 text-xs">
      {RESOURCE_KEYS.map((k) => (
        <span key={k} className="flex items-baseline gap-1">
          <span className="text-[var(--color-muted-foreground)]">{RESOURCE_LABELS[k]}:</span>
          <span className="font-medium text-[var(--color-foreground)]">
            {formatResource(data[k])}
          </span>
          <span className="text-[var(--color-muted-foreground)]">
            (+{data.perTick[k].toFixed(2)}/t)
          </span>
        </span>
      ))}
    </div>
  );
}

function TickCounter() {
  const currentTick = useGameStore((s) => s.currentTick);
  return (
    <span
      className="text-xs text-[var(--color-muted-foreground)]"
      title="The game advances every 30 seconds. Resource production, march arrivals, and battle results are processed each tick."
    >
      Tick #{currentTick === null ? '–' : currentTick}
    </span>
  );
}

function SocketIndicator() {
  const wsConnected = useGameStore((s) => s.wsConnected);

  return (
    <div
      className={cn(
        'flex items-center gap-1.5 text-xs font-medium',
        wsConnected ? 'text-[var(--color-success)]' : 'text-[var(--color-muted-foreground)]',
      )}
      title={wsConnected ? 'WebSocket: connected' : 'WebSocket: reconnecting'}
    >
      {wsConnected ? (
        <>
          <span className="h-2 w-2 rounded-full bg-[var(--color-success)]" />
          <span>Live</span>
        </>
      ) : (
        <>
          <Loader2 className="h-3 w-3 animate-spin" />
          <span>Reconnecting...</span>
        </>
      )}
    </div>
  );
}

export function TopBar() {
  return (
    <header className="flex h-14 items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-card)] px-4">
      <ResourceBar />
      <TickCounter />
      <SocketIndicator />
    </header>
  );
}
