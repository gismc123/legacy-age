import { useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth.store';
import { useArmy, useMarches, useCities, useCell } from '@/hooks/api.hooks';
import { apiClient } from '@/api/client';
import { cn, formatResource } from '@/lib/utils';
import type { MarchDetail } from '@/types/api';
import { TrainUnitsCard } from '@/components/game/TrainUnitsCard';
import { HospitalCard } from '@/components/game/HospitalCard';
import { MarchDetailPanel } from '@/components/game/MarchDetailPanel';

// ---------------------------------------------------------------------------
// Unit stats (client-side reference data)
// ---------------------------------------------------------------------------

interface UnitStat {
  label: string;
  atk: number;
  def: number;
  hp: number;
  spd: number;
  carry: number;
}

const UNIT_STATS: Record<string, UnitStat> = {
  militia:   { label: 'Militia',   atk: 15, def: 5,  hp: 80,  spd: 3, carry: 1.0 },
  archer:    { label: 'Archer',    atk: 35, def: 8,  hp: 100, spd: 5, carry: 0.5 },
  swordsman: { label: 'Swordsman', atk: 50, def: 20, hp: 150, spd: 2, carry: 1.5 },
  cavalry:   { label: 'Cavalry',   atk: 60, def: 15, hp: 120, spd: 8, carry: 2.0 },
  spearman:  { label: 'Spearman',  atk: 25, def: 25, hp: 130, spd: 3, carry: 1.0 },
};

function getUnitLabel(type: string): string {
  return UNIT_STATS[type]?.label ?? type.charAt(0).toUpperCase() + type.slice(1);
}

// ---------------------------------------------------------------------------
// Travel time estimate (cosmetic only — server recomputes on submit)
// ---------------------------------------------------------------------------

function estimateTravelTicks(
  cityX: number,
  cityY: number,
  targetX: number,
  targetY: number,
  units: Record<string, number>,
): number | null {
  const hasUnits = Object.values(units).some((c) => c > 0);
  if (!hasUnits) return null;

  // Minimum speed among units sent
  const minSpd = Object.entries(units)
    .filter(([, count]) => count > 0)
    .map(([type]) => UNIT_STATS[type]?.spd ?? 3)
    .reduce((a, b) => Math.min(a, b), Infinity);

  if (!isFinite(minSpd) || minSpd === 0) return null;

  const dist = Math.sqrt((targetX - cityX) ** 2 + (targetY - cityY) ** 2);
  return Math.ceil(dist / minSpd);
}

function estimateCarryCapacity(units: Record<string, number>): number {
  return Object.entries(units)
    .filter(([, count]) => count > 0)
    .reduce((total, [type, count]) => {
      return total + count * (UNIT_STATS[type]?.carry ?? 1) * 50;
    }, 0);
}

// ---------------------------------------------------------------------------
// Garrison Table
// ---------------------------------------------------------------------------

function GarrisonTable({ army }: { army: Record<string, number> }) {
  const unitEntries = Object.entries(army).filter(([, count]) => count >= 0);

  if (unitEntries.length === 0) {
    return (
      <p className="text-sm text-[var(--color-muted-foreground)]">No garrison data available</p>
    );
  }

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-[var(--color-border)] text-left text-xs text-[var(--color-muted-foreground)]">
          <th className="pb-2 pr-4 font-medium">Unit</th>
          <th className="pb-2 pr-4 font-medium text-right">Count</th>
          <th className="pb-2 pr-4 font-medium text-right">ATK</th>
          <th className="pb-2 pr-4 font-medium text-right">DEF</th>
          <th className="pb-2 pr-4 font-medium text-right">HP</th>
          <th className="pb-2 pr-4 font-medium text-right">SPD</th>
          <th className="pb-2 font-medium text-right">Carry</th>
        </tr>
      </thead>
      <tbody>
        {unitEntries.map(([type, count]) => {
          const stats = UNIT_STATS[type];
          return (
            <tr
              key={type}
              className={cn(
                'border-b border-[var(--color-border)]/50',
                count === 0 && 'opacity-40',
              )}
            >
              <td className="py-1.5 pr-4 font-medium">{getUnitLabel(type)}</td>
              <td className="py-1.5 pr-4 text-right tabular-nums">{count.toLocaleString()}</td>
              <td className="py-1.5 pr-4 text-right tabular-nums text-[var(--color-muted-foreground)]">
                {stats?.atk ?? '—'}
              </td>
              <td className="py-1.5 pr-4 text-right tabular-nums text-[var(--color-muted-foreground)]">
                {stats?.def ?? '—'}
              </td>
              <td className="py-1.5 pr-4 text-right tabular-nums text-[var(--color-muted-foreground)]">
                {stats?.hp ?? '—'}
              </td>
              <td className="py-1.5 pr-4 text-right tabular-nums text-[var(--color-muted-foreground)]">
                {stats?.spd ?? '—'}
              </td>
              <td className="py-1.5 text-right tabular-nums text-[var(--color-muted-foreground)]">
                {stats ? stats.carry.toFixed(2) : '—'}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------
// Active Marches List
// ---------------------------------------------------------------------------

function MarchesList({
  marches,
  onSelect,
}: {
  marches: MarchDetail[];
  onSelect: (id: string) => void;
}) {
  const active = marches.filter((m) => m.phase !== 'completed');

  if (active.length === 0) {
    return <p className="text-sm text-[var(--color-muted-foreground)]">No active marches</p>;
  }

  return (
    <ul className="space-y-2">
      {active.map((m) => {
        const totalLoot = m.loot
          ? Object.values(m.loot).reduce((s, v) => s + v, 0)
          : 0;

        return (
          <li key={m.id}>
            <button
              type="button"
              onClick={() => { onSelect(m.id); }}
              className="w-full rounded-md border border-[var(--color-border)] px-3 py-2 text-left text-sm transition-colors hover:border-[var(--color-primary)]/50 hover:bg-[var(--color-muted)]"
            >
              <div className="flex items-center gap-2">
                <span className={cn(
                  'rounded px-1.5 py-0.5 text-xs font-medium',
                  m.phase === 'outgoing'
                    ? 'bg-blue-900/50 text-blue-300'
                    : 'bg-green-900/50 text-green-300',
                )}>
                  {m.phase === 'outgoing' ? 'Outgoing' : 'Returning'}
                </span>
                <span className="font-medium">
                  ({m.targetX}, {m.targetY})
                </span>
                <span className="text-[var(--color-muted-foreground)]">
                  · {m.ticksRemaining} tick{m.ticksRemaining !== 1 ? 's' : ''} remaining
                </span>
                <span className="ml-auto text-xs text-[var(--color-muted-foreground)]">Details →</span>
              </div>
              {m.phase === 'returning' && totalLoot > 0 && (
                <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                  Returning with {formatResource(totalLoot)} total loot
                </p>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Send March Form
// ---------------------------------------------------------------------------

interface SendMarchFormProps {
  cityId: string;
  cityX: number;
  cityY: number;
  army: Record<string, number>;
  prefilledTarget?: { targetX: number; targetY: number } | null;
}

function SendMarchForm({ cityId, cityX, cityY, army, prefilledTarget }: SendMarchFormProps) {
  const queryClient = useQueryClient();

  const [targetX, setTargetX] = useState<string>(
    prefilledTarget ? String(prefilledTarget.targetX) : '',
  );
  const [targetY, setTargetY] = useState<string>(
    prefilledTarget ? String(prefilledTarget.targetY) : '',
  );
  const [units, setUnits] = useState<Record<string, number>>(
    Object.fromEntries(Object.keys(army).map((k) => [k, 0])),
  );
  const [autoRetreat, setAutoRetreat] = useState(false);
  const [lookupCoords, setLookupCoords] = useState<{ x: number; y: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Cell lookup
  const { data: lookupCell, isFetching: lookupFetching } = useCell(
    lookupCoords?.x ?? null,
    lookupCoords?.y ?? null,
  );

  const sendMarchMutation = useMutation({
    mutationFn: () => {
      const tx = parseInt(targetX, 10);
      const ty = parseInt(targetY, 10);
      if (isNaN(tx) || isNaN(ty)) throw new Error('Invalid coordinates');
      return apiClient.sendMarch(cityId, { targetX: tx, targetY: ty, units, autoRetreat });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['marches', cityId] });
      void queryClient.invalidateQueries({ queryKey: ['army', cityId] });
      setUnits(Object.fromEntries(Object.keys(army).map((k) => [k, 0])));
      setTargetX('');
      setTargetY('');
      setError(null);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Failed to send march');
    },
  });

  // Travel estimate
  const tx = parseInt(targetX, 10);
  const ty = parseInt(targetY, 10);
  const validCoords = !isNaN(tx) && !isNaN(ty);
  const travelTicks = validCoords ? estimateTravelTicks(cityX, cityY, tx, ty, units) : null;
  const carryCapacity = estimateCarryCapacity(units);

  function handleLookup() {
    if (validCoords) {
      setLookupCoords({ x: tx, y: ty });
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    sendMarchMutation.mutate();
  }

  const unitKeys = Object.keys(army);

  return (
    <form onSubmit={(e) => { void handleSubmit(e); }} className="space-y-4">
      {/* Target coordinates */}
      <div className="flex items-end gap-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--color-muted-foreground)]">
            Target X
          </label>
          <input
            type="number"
            value={targetX}
            onChange={(e) => { setTargetX(e.target.value); }}
            className="w-24 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1.5 text-sm text-[var(--color-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
            placeholder="X"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--color-muted-foreground)]">
            Target Y
          </label>
          <input
            type="number"
            value={targetY}
            onChange={(e) => { setTargetY(e.target.value); }}
            className="w-24 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1.5 text-sm text-[var(--color-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
            placeholder="Y"
          />
        </div>
        <button
          type="button"
          onClick={handleLookup}
          disabled={!validCoords || lookupFetching}
          className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs text-[var(--color-foreground)] hover:bg-[var(--color-muted)] disabled:opacity-50"
        >
          {lookupFetching ? 'Looking up…' : 'Look Up Cell'}
        </button>
      </div>

      {/* Cell lookup result */}
      {lookupCell && (
        <div className="space-y-1.5 rounded-md border border-[var(--color-border)] bg-[var(--color-muted)] px-3 py-2 text-xs text-[var(--color-muted-foreground)]">
          <p>
            <span className="font-medium text-[var(--color-foreground)]">
              ({lookupCell.x}, {lookupCell.y})
            </span>
            {' — '}
            <span className="capitalize">{lookupCell.terrain}</span>
            {lookupCell.resourceBonus && (
              <span className="ml-1">
                (+{lookupCell.resourceBonus.pct}% {lookupCell.resourceBonus.type})
              </span>
            )}
          </p>
          {lookupCell.occupant ? (
            <p>
              <span className="font-medium text-[var(--color-foreground)]">{lookupCell.occupant.cityName}</span>
              {' '}({lookupCell.occupant.ownerUsername})
            </p>
          ) : (
            <p>Unoccupied</p>
          )}
          <p>
            Distance:{' '}
            {Math.round(
              Math.sqrt((lookupCell.x - cityX) ** 2 + (lookupCell.y - cityY) ** 2) * 10,
            ) / 10}{' '}
            cells from your city
          </p>
          {(!lookupCell.isBuildable || lookupCell.terrain === 'lake') && (
            <p className="font-medium text-[var(--color-destructive)]">
              ⚠ Cannot march to this terrain
            </p>
          )}
        </div>
      )}

      {/* Units to send */}
      {unitKeys.length > 0 ? (
        <div>
          <p className="mb-2 text-xs font-medium text-[var(--color-muted-foreground)]">Units to Send</p>
          <div className="space-y-2">
            {unitKeys.map((type) => {
              const available = army[type] ?? 0;
              const sending = units[type] ?? 0;
              return (
                <div key={type} className="flex items-center gap-3">
                  <span className="w-24 text-sm">{getUnitLabel(type)}</span>
                  <input
                    type="number"
                    min={0}
                    max={available}
                    value={sending}
                    onChange={(e) => {
                      const v = Math.max(0, Math.min(available, parseInt(e.target.value, 10) || 0));
                      setUnits((prev) => ({ ...prev, [type]: v }));
                    }}
                    className="w-20 rounded border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1 text-sm text-[var(--color-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
                  />
                  <span className="text-xs text-[var(--color-muted-foreground)]">
                    / {available.toLocaleString()} available
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-sm text-[var(--color-muted-foreground)]">No units in garrison</p>
      )}

      {/* Auto-retreat */}
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={autoRetreat}
          onChange={(e) => { setAutoRetreat(e.target.checked); }}
          className="rounded border-[var(--color-border)]"
        />
        <span>Auto-Retreat</span>
        <span className="text-xs text-[var(--color-muted-foreground)]">
          (retreat if &lt; 10% HP remaining)
        </span>
      </label>

      {/* Estimates */}
      <div className="space-y-0.5 text-xs text-[var(--color-muted-foreground)]">
        {travelTicks !== null && (
          <p>Estimated travel time: {travelTicks} tick{travelTicks !== 1 ? 's' : ''} (~{travelTicks}s)</p>
        )}
        {carryCapacity > 0 && (
          <p>Carry capacity: {formatResource(carryCapacity)} units</p>
        )}
      </div>

      {error && (
        <p className="text-sm text-[var(--color-destructive)]">{error}</p>
      )}

      <button
        type="submit"
        disabled={sendMarchMutation.isPending || !validCoords}
        className="rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-foreground)] transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {sendMarchMutation.isPending ? 'Sending…' : 'Send March'}
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function ArmyPage() {
  const cityId = useAuthStore((s) => s.cityId);
  const { data: cities } = useCities();
  const { data: army, isLoading: armyLoading } = useArmy(cityId ?? '');
  const { data: marches, isLoading: marchesLoading } = useMarches(cityId ?? '');
  const location = useLocation();
  const prefilledTarget = (location.state as { targetX: number; targetY: number } | null) ?? null;
  const [selectedMarchId, setSelectedMarchId] = useState<string | null>(null);

  const city = cities?.[0];

  if (!cityId) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-[var(--color-muted-foreground)]">
        Loading city data…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-[var(--color-foreground)]">Army</h1>

      {/* Garrison */}
      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
        <h2 className="mb-4 text-sm font-semibold text-[var(--color-foreground)]">Garrison</h2>
        {armyLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-3 animate-pulse rounded bg-[var(--color-muted)]" />
            ))}
          </div>
        ) : army ? (
          <GarrisonTable army={army} />
        ) : (
          <p className="text-sm text-[var(--color-muted-foreground)]">Failed to load garrison</p>
        )}
      </div>

      {/* Active Marches */}
      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
        <h2 className="mb-4 text-sm font-semibold text-[var(--color-foreground)]">Active Marches</h2>
        {marchesLoading ? (
          <div className="h-3 animate-pulse rounded bg-[var(--color-muted)]" />
        ) : marches ? (
          <MarchesList marches={marches} onSelect={setSelectedMarchId} />
        ) : (
          <p className="text-sm text-[var(--color-muted-foreground)]">Failed to load marches</p>
        )}
      </div>

      {/* Hospital */}
      <HospitalCard />

      {/* Train Units */}
      <TrainUnitsCard />

      {/* Send March */}
      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
        <h2 className="mb-4 text-sm font-semibold text-[var(--color-foreground)]">Send March</h2>
        {army && city ? (
          <SendMarchForm
            cityId={cityId}
            cityX={city.coordX}
            cityY={city.coordY}
            army={army}
            prefilledTarget={prefilledTarget}
          />
        ) : (
          <p className="text-sm text-[var(--color-muted-foreground)]">
            {armyLoading ? 'Loading…' : 'No army data available'}
          </p>
        )}
      </div>

      {/* March detail panel */}
      {selectedMarchId && (
        <MarchDetailPanel
          marchId={selectedMarchId}
          onClose={() => { setSelectedMarchId(null); }}
        />
      )}
    </div>
  );
}
