import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useMarch } from '@/hooks/api.hooks';
import { cn } from '@/lib/utils';

const UNIT_LABELS: Record<string, string> = {
  militia:   'Militia',
  archer:    'Archer',
  swordsman: 'Swordsman',
  cavalry:   'Cavalry',
  spearman:  'Spearman',
};

const TICK_SECONDS = 30;

function formatCountdown(secs: number): string {
  if (secs <= 0) return 'Arriving soon…';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${m}m ${s}s remaining`;
  if (m > 0) return `${m}m ${s}s remaining`;
  return `${s}s remaining`;
}

interface MarchDetailPanelProps {
  marchId: string;
  onClose: () => void;
}

export function MarchDetailPanel({ marchId, onClose }: MarchDetailPanelProps) {
  const { data: march, isLoading, isError } = useMarch(marchId);

  // Live countdown — computed in timer callbacks; never calls Date.now() during render
  const endTimeRef = useRef<number | null>(null);
  const [secsRemaining, setSecsRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (march?.ticksRemaining == null) return;
    endTimeRef.current = Date.now() + march.ticksRemaining * TICK_SECONDS * 1000;
    function tick() {
      if (endTimeRef.current !== null) {
        setSecsRemaining(Math.max(0, Math.floor((endTimeRef.current - Date.now()) / 1000)));
      }
    }
    // Near-immediate first update, then every second
    const first = setTimeout(tick, 0);
    const interval = setInterval(tick, 1_000);
    return () => { clearTimeout(first); clearInterval(interval); };
  }, [march?.ticksRemaining]);

  const unitEntries = march
    ? Object.entries(march.units).filter(([, n]) => n > 0)
    : [];

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/40"
        onClick={onClose}
      />

      {/* Panel */}
      <div className="fixed inset-y-0 right-0 z-50 flex w-80 flex-col border-l border-[var(--color-border)] bg-[var(--color-card)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 py-3">
          <h2 className="text-sm font-semibold text-[var(--color-foreground)]">March Detail</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {isLoading && (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-4 animate-pulse rounded bg-[var(--color-muted)]" />
              ))}
            </div>
          )}

          {isError && (
            <p className="text-sm text-[var(--color-destructive)]">Failed to load march details</p>
          )}

          {march && (
            <>
              {/* Status */}
              <div>
                <p className="text-xs text-[var(--color-muted-foreground)]">Status</p>
                <span className={cn(
                  'mt-1 inline-block rounded px-2 py-0.5 text-xs font-medium capitalize',
                  march.phase === 'outgoing'
                    ? 'bg-blue-900/50 text-blue-300'
                    : march.phase === 'returning'
                      ? 'bg-green-900/50 text-green-300'
                      : 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)]',
                )}>
                  {march.phase}
                </span>
              </div>

              {/* Target */}
              <div>
                <p className="text-xs text-[var(--color-muted-foreground)]">Destination</p>
                <p className="mt-1 text-sm font-medium text-[var(--color-foreground)]">
                  ({march.targetX}, {march.targetY})
                </p>
              </div>

              {/* Countdown */}
              <div>
                <p className="text-xs text-[var(--color-muted-foreground)]">
                  {march.phase === 'returning' ? 'Returns in' : 'Arrives in'}
                </p>
                <p className="mt-1 text-sm font-medium text-[var(--color-foreground)]">
                  {march.ticksRemaining} tick{march.ticksRemaining !== 1 ? 's' : ''}
                </p>
                {secsRemaining !== null && (
                  <p className="text-xs text-[var(--color-muted-foreground)]">
                    {formatCountdown(secsRemaining)}
                  </p>
                )}
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-muted)]">
                  <div
                    className="h-full bg-[var(--color-primary)] transition-all duration-1000"
                    style={{
                      width: `${march.ticksTotal > 0
                        ? Math.max(0, 100 - (march.ticksRemaining / march.ticksTotal) * 100)
                        : 0}%`,
                    }}
                  />
                </div>
              </div>

              {/* Units */}
              <div>
                <p className="mb-2 text-xs text-[var(--color-muted-foreground)]">
                  {march.phase === 'outgoing' ? 'Units Sent' : 'Units Returning'}
                </p>
                {unitEntries.length === 0 ? (
                  <p className="text-sm text-[var(--color-muted-foreground)]">No unit data</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[var(--color-border)] text-left text-xs text-[var(--color-muted-foreground)]">
                        <th className="pb-1.5 font-medium">Unit</th>
                        <th className="pb-1.5 text-right font-medium">Count</th>
                      </tr>
                    </thead>
                    <tbody>
                      {unitEntries.map(([type, count]) => (
                        <tr key={type} className="border-b border-[var(--color-border)]/40">
                          <td className="py-1.5 text-[var(--color-foreground)]">
                            {UNIT_LABELS[type] ?? type}
                          </td>
                          <td className="py-1.5 text-right tabular-nums text-[var(--color-foreground)]">
                            {count.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Auto-retreat */}
              <div>
                <p className="text-xs text-[var(--color-muted-foreground)]">Auto-Retreat</p>
                <p className="mt-1 text-sm text-[var(--color-foreground)]">
                  {march.autoRetreat ? 'Enabled' : 'Disabled'}
                </p>
              </div>

              {/* Battle link */}
              {march.battleId && (
                <div>
                  <p className="text-xs text-[var(--color-muted-foreground)]">Battle Report</p>
                  <a
                    href={`/battles/${march.battleId}`}
                    className="mt-1 inline-block text-sm text-[var(--color-primary)] hover:underline"
                  >
                    View Report →
                  </a>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-[var(--color-border)] p-4">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-md border border-[var(--color-border)] py-2 text-sm font-medium text-[var(--color-foreground)] transition-colors hover:bg-[var(--color-muted)]"
          >
            Close
          </button>
        </div>
      </div>
    </>
  );
}
