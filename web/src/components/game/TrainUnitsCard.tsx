import { useState } from 'react';
import { useTrainUnits } from '@/hooks/api.hooks';

interface TrainableUnit {
  slug: string;
  label: string;
  atk: number;
  def: number;
  hp: number;
  spd: number;
}

const TRAINABLE_UNITS: TrainableUnit[] = [
  { slug: 'militia',   label: 'Militia',    atk: 15, def: 5,  hp: 80,  spd: 3 },
  { slug: 'swordsman', label: 'Swordsman',  atk: 50, def: 20, hp: 150, spd: 2 },
  { slug: 'pikeman',   label: 'Pikeman',    atk: 25, def: 25, hp: 130, spd: 3 },
  { slug: 'archer',    label: 'Archer',     atk: 35, def: 8,  hp: 100, spd: 5 },
  { slug: 'crossbow',  label: 'Crossbow',   atk: 45, def: 10, hp: 90,  spd: 4 },
  { slug: 'cavalry',   label: 'Cavalry',    atk: 60, def: 15, hp: 120, spd: 8 },
  { slug: 'catapult',  label: 'Catapult',   atk: 80, def: 5,  hp: 200, spd: 1 },
];

function formatCompletionTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return iso;
  }
}

export function TrainUnitsCard() {
  const trainMutation = useTrainUnits();
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [rowToast, setRowToast] = useState<Record<string, string>>({});
  const [pendingSlug, setPendingSlug] = useState<string | null>(null);

  function handleTrain(unit: TrainableUnit) {
    const raw = amounts[unit.slug] ?? '';
    const count = parseInt(raw, 10);
    if (!raw || isNaN(count) || count < 1) {
      setRowErrors((prev) => ({ ...prev, [unit.slug]: 'Enter a valid amount (≥ 1)' }));
      return;
    }

    setRowErrors((prev) => ({ ...prev, [unit.slug]: '' }));
    setRowToast((prev) => ({ ...prev, [unit.slug]: '' }));
    setPendingSlug(unit.slug);

    trainMutation.mutate(
      { unitSlug: unit.slug, count },
      {
        onSuccess: (data) => {
          const time = formatCompletionTime(data.estimatedCompletionAt);
          setRowToast((prev) => ({
            ...prev,
            [unit.slug]: `Training ${data.count} ${unit.label} — ready at ${time}`,
          }));
          setAmounts((prev) => ({ ...prev, [unit.slug]: '' }));
          setPendingSlug(null);
        },
        onError: (err) => {
          const msg = err instanceof Error ? err.message : 'Training failed';
          const display =
            msg.toLowerCase().includes('resource') || msg.toLowerCase().includes('insufficient')
              ? 'Not enough resources'
              : msg.toLowerCase().includes('full') || msg.toLowerCase().includes('queue')
                ? 'Training queue is full'
                : msg;
          setRowErrors((prev) => ({ ...prev, [unit.slug]: display }));
          setPendingSlug(null);
        },
      },
    );
  }

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
      <h2 className="mb-4 text-sm font-semibold text-[var(--color-foreground)]">Train Units</h2>
      <div className="space-y-3">
        {TRAINABLE_UNITS.map((unit) => {
          const isPending = pendingSlug === unit.slug;
          const error = rowErrors[unit.slug];
          const toast = rowToast[unit.slug];

          return (
            <div key={unit.slug}>
              <div className="flex items-center gap-3">
                {/* Unit name */}
                <span className="w-24 text-sm font-medium text-[var(--color-foreground)]">
                  {unit.label}
                </span>

                {/* Stats */}
                <span className="hidden w-40 text-xs text-[var(--color-muted-foreground)] sm:block">
                  ATK {unit.atk} · DEF {unit.def} · HP {unit.hp} · SPD {unit.spd}
                </span>

                {/* Amount input */}
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={amounts[unit.slug] ?? ''}
                  onChange={(e) => {
                    setAmounts((prev) => ({ ...prev, [unit.slug]: e.target.value }));
                    if (rowErrors[unit.slug]) {
                      setRowErrors((prev) => ({ ...prev, [unit.slug]: '' }));
                    }
                  }}
                  placeholder="Amount"
                  className="w-24 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1.5 text-sm text-[var(--color-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
                />

                {/* Train button */}
                <button
                  type="button"
                  onClick={() => { handleTrain(unit); }}
                  disabled={isPending}
                  className="rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary-foreground)] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {isPending ? 'Training…' : 'Train'}
                </button>
              </div>

              {/* Per-row feedback */}
              {error && (
                <p className="mt-1 pl-24 text-xs text-[var(--color-destructive)]">{error}</p>
              )}
              {!error && toast && (
                <p className="mt-1 pl-24 text-xs text-green-400">{toast}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
