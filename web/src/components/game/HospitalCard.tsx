import { useState } from 'react';
import { useHospital, useHealUnits, useCancelHeal } from '@/hooks/api.hooks';

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function HospitalCard() {
  const { data, isLoading } = useHospital();
  const healMutation = useHealUnits();
  const cancelMutation = useCancelHeal();

  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [cancelMessage, setCancelMessage] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
        <h2 className="mb-4 text-sm font-semibold text-[var(--color-foreground)]">Hospital</h2>
        <div className="h-3 w-48 animate-pulse rounded bg-[var(--color-muted)]" />
      </div>
    );
  }

  if (!data) return null;

  const { wounded, totalWounded, activeQueue } = data;
  const woundedEntries = Object.entries(wounded).filter(([, n]) => n > 0);

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
      <h2 className="mb-4 text-sm font-semibold text-[var(--color-foreground)]">Hospital</h2>

      {/* State A — no wounded */}
      {totalWounded === 0 && !activeQueue && (
        <p className="text-sm text-[var(--color-muted-foreground)]">No wounded units</p>
      )}

      {/* State C — active heal order */}
      {activeQueue && (
        <div className="space-y-3">
          <div>
            <p className="text-sm text-[var(--color-foreground)]">
              Healing {activeQueue.count.toLocaleString()}{' '}
              {capitalize(activeQueue.unitSlug)} — done at{' '}
              {formatTime(activeQueue.estimatedCompletionAt)}
            </p>
            <p className="mt-0.5 text-xs text-[var(--color-muted-foreground)]">
              {activeQueue.ticksRemaining} tick{activeQueue.ticksRemaining !== 1 ? 's' : ''}{' '}
              remaining
            </p>
          </div>

          {/* Progress bar */}
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--color-muted)]">
            <div
              className="h-full rounded-full bg-[var(--color-primary)] transition-all"
              style={{ width: `${activeQueue.progressPct}%` }}
            />
          </div>

          {cancelMessage && (
            <p className="text-xs text-[var(--color-muted-foreground)]">{cancelMessage}</p>
          )}

          <button
            type="button"
            disabled={cancelMutation.isPending}
            onClick={() => {
              setCancelMessage(null);
              cancelMutation.mutate(activeQueue.id, {
                onSuccess: (result) => {
                  const total =
                    result.refunded.food +
                    result.refunded.wood +
                    result.refunded.iron;
                  setCancelMessage(
                    `Healing cancelled. ${activeQueue.count} ${capitalize(activeQueue.unitSlug)} returned to wounded pool.` +
                      (total > 0 ? ' Resources partially refunded.' : ''),
                  );
                },
                onError: (err) => {
                  setCancelMessage(
                    err instanceof Error ? err.message : 'Failed to cancel healing',
                  );
                },
              });
            }}
            className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium text-[var(--color-foreground)] transition-colors hover:bg-[var(--color-destructive)] hover:text-white disabled:opacity-50"
          >
            {cancelMutation.isPending ? 'Cancelling…' : 'Cancel Healing'}
          </button>
        </div>
      )}

      {/* State B — wounded present, no active order */}
      {!activeQueue && woundedEntries.length > 0 && (
        <div className="space-y-4">
          {/* Wounded breakdown */}
          <div className="space-y-2">
            {woundedEntries.map(([slug, count]) => {
              const isPending =
                healMutation.isPending && healMutation.variables?.unitSlug === slug;
              const error = rowErrors[slug];

              return (
                <div key={slug}>
                  <div className="flex items-center gap-3">
                    <span className="w-24 text-sm font-medium text-[var(--color-foreground)]">
                      {capitalize(slug)}
                    </span>
                    <span className="w-20 text-xs text-[var(--color-muted-foreground)]">
                      {count.toLocaleString()} wounded
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={count}
                      step={1}
                      value={amounts[slug] ?? ''}
                      onChange={(e) => {
                        setAmounts((prev) => ({ ...prev, [slug]: e.target.value }));
                        if (rowErrors[slug]) {
                          setRowErrors((prev) => ({ ...prev, [slug]: '' }));
                        }
                      }}
                      placeholder="Amount"
                      className="w-24 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1.5 text-sm text-[var(--color-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={isPending || healMutation.isPending}
                      onClick={() => {
                        const raw = amounts[slug] ?? '';
                        const n = parseInt(raw, 10);
                        if (!raw || isNaN(n) || n < 1) {
                          setRowErrors((prev) => ({
                            ...prev,
                            [slug]: 'Enter a valid amount (≥ 1)',
                          }));
                          return;
                        }
                        if (n > count) {
                          setRowErrors((prev) => ({
                            ...prev,
                            [slug]: `Cannot heal more than ${count} ${capitalize(slug)}`,
                          }));
                          return;
                        }
                        setRowErrors((prev) => ({ ...prev, [slug]: '' }));
                        healMutation.mutate(
                          { unitSlug: slug, count: n },
                          {
                            onSuccess: () => {
                              setAmounts((prev) => ({ ...prev, [slug]: '' }));
                            },
                            onError: (err) => {
                              const msg =
                                err instanceof Error ? err.message : 'Healing failed';
                              const display = msg
                                .toLowerCase()
                                .includes('resource') ||
                                msg.toLowerCase().includes('insufficient')
                                  ? 'Not enough food to begin healing'
                                  : msg.toLowerCase().includes('slot') ||
                                      msg.toLowerCase().includes('progress')
                                    ? 'A heal order is already in progress'
                                    : msg;
                              setRowErrors((prev) => ({ ...prev, [slug]: display }));
                            },
                          },
                        );
                      }}
                      className="rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary-foreground)] transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {isPending ? 'Healing…' : 'Heal'}
                    </button>
                  </div>
                  {error && (
                    <p className="mt-1 pl-48 text-xs text-[var(--color-destructive)]">{error}</p>
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-xs text-[var(--color-muted-foreground)]">
            {totalWounded.toLocaleString()} total wounded · Only one unit type can be healed at a time
          </p>
        </div>
      )}
    </div>
  );
}
