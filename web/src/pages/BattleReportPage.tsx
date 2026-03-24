import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ChevronDown, ChevronUp, ArrowLeft } from 'lucide-react';
import { useAuthStore } from '@/store/auth.store';
import { useBattle } from '@/hooks/api.hooks';
import { cn, formatResource } from '@/lib/utils';
import type { BattleReport, BattleRound, ResourceSet } from '@/types/api';

// ---------------------------------------------------------------------------
// Outcome helpers
// ---------------------------------------------------------------------------

function outcomeLabel(report: BattleReport, myUsername: string | null): string {
  const iAmAttacker = report.attackerUsername === myUsername;
  switch (report.outcome) {
    case 'attacker_victory':
      return iAmAttacker ? 'Victory' : 'Defeat';
    case 'defender_victory':
      return iAmAttacker ? 'Defeat' : 'Victory';
    case 'draw':
      return 'Draw';
    case 'retreat':
      return 'Retreat';
  }
}

function outcomeClass(report: BattleReport, myUsername: string | null): string {
  const label = outcomeLabel(report, myUsername);
  switch (label) {
    case 'Victory': return 'text-green-400';
    case 'Defeat': return 'text-red-400';
    case 'Draw': return 'text-yellow-400';
    default: return 'text-[var(--color-muted-foreground)]';
  }
}

function outcomeHeadline(report: BattleReport): string {
  const label =
    report.outcome === 'attacker_victory' ? 'Attacker Victory' :
    report.outcome === 'defender_victory' ? 'Defender Victory' :
    report.outcome === 'draw' ? 'Draw' :
    'Retreat';
  return `${label} in ${report.roundsFought} round${report.roundsFought !== 1 ? 's' : ''}`;
}

// ---------------------------------------------------------------------------
// Casualties summary
// ---------------------------------------------------------------------------

function CasualtySummary({ label, casualties }: { label: string; casualties: Record<string, number> }) {
  const entries = Object.entries(casualties).filter(([, n]) => n > 0);
  return (
    <div>
      <span className="text-[var(--color-muted-foreground)]">{label}: </span>
      {entries.length === 0 ? (
        <span className="text-[var(--color-foreground)]">None</span>
      ) : (
        <span className="text-[var(--color-foreground)]">
          {entries.map(([unit, n]) => `${n} ${unit.charAt(0).toUpperCase() + unit.slice(1)}`).join(', ')}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Loot display
// ---------------------------------------------------------------------------

function LootDisplay({ loot }: { loot: ResourceSet }) {
  const parts: string[] = [];
  if (loot.food > 0) parts.push(`${formatResource(loot.food)} Food`);
  if (loot.wood > 0) parts.push(`${formatResource(loot.wood)} Wood`);
  if (loot.stone > 0) parts.push(`${formatResource(loot.stone)} Stone`);
  if (loot.iron > 0) parts.push(`${formatResource(loot.iron)} Iron`);
  if (loot.gold > 0) parts.push(`${formatResource(loot.gold)} Gold`);
  if (parts.length === 0) return <span className="text-[var(--color-muted-foreground)]">None</span>;
  return <span className="text-yellow-400">{parts.join('  ')}</span>;
}

// ---------------------------------------------------------------------------
// Round detail
// ---------------------------------------------------------------------------

function RoundDetail({ round, isOpen, onToggle }: {
  round: BattleRound;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const hasRangeEvents = round.events.some((e) => e.phase === 'range');
  const hasMeleeEvents = round.events.some((e) => e.phase === 'melee');

  const rangeEvents = round.events.filter((e) => e.phase === 'range');
  const meleeEvents = round.events.filter((e) => e.phase === 'melee');

  return (
    <div className="rounded-md border border-[var(--color-border)]">
      {/* Round header (clickable) */}
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-[var(--color-muted)]/30 transition-colors"
      >
        <span className="text-sm font-medium text-[var(--color-foreground)]">
          Round {round.roundNum}
        </span>
        <div className="flex items-center gap-4 text-xs text-[var(--color-muted-foreground)]">
          {Object.entries(round.casualtiesAttacker).some(([, n]) => n > 0) && (
            <span className="text-red-400">
              Atk: -{Object.values(round.casualtiesAttacker).reduce((a, b) => a + b, 0)}
            </span>
          )}
          {Object.entries(round.casualtiesDefender).some(([, n]) => n > 0) && (
            <span className="text-blue-400">
              Def: -{Object.values(round.casualtiesDefender).reduce((a, b) => a + b, 0)}
            </span>
          )}
          {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </div>
      </button>

      {/* Round body */}
      {isOpen && (
        <div className="border-t border-[var(--color-border)] px-4 py-3 text-xs space-y-3">
          {/* Range phase */}
          {hasRangeEvents && (
            <div>
              <p className="mb-1.5 font-semibold text-[var(--color-muted-foreground)] uppercase tracking-wide text-[10px]">
                Range Phase
              </p>
              <ul className="space-y-0.5">
                {rangeEvents.map((ev, i) => (
                  <li key={i} className="text-[var(--color-foreground)]">
                    <span className={cn(
                      'font-medium',
                      ev.actorSide === 'attacker' ? 'text-red-400' : 'text-blue-400',
                    )}>
                      {ev.actor}
                    </span>
                    {' → '}
                    <span className="font-medium">{ev.target}</span>:{' '}
                    <span className="text-[var(--color-muted-foreground)]">
                      {ev.mitigatedDamage.toLocaleString()} dmg,{' '}
                      {ev.targetKilled} killed ({ev.targetRemaining} remain)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Melee phase */}
          {hasMeleeEvents && (
            <div>
              <p className="mb-1.5 font-semibold text-[var(--color-muted-foreground)] uppercase tracking-wide text-[10px]">
                Melee Phase
              </p>
              <ul className="space-y-0.5">
                {meleeEvents.map((ev, i) => (
                  <li key={i} className="text-[var(--color-foreground)]">
                    <span className={cn(
                      'font-medium',
                      ev.actorSide === 'attacker' ? 'text-red-400' : 'text-blue-400',
                    )}>
                      {ev.actor}
                    </span>
                    {' → '}
                    <span className="font-medium">{ev.target}</span>:{' '}
                    <span className="text-[var(--color-muted-foreground)]">
                      {ev.mitigatedDamage.toLocaleString()} dmg,{' '}
                      {ev.targetKilled} killed ({ev.targetRemaining} remain)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Round casualties */}
          <div className="space-y-0.5 border-t border-[var(--color-border)]/50 pt-2 text-[var(--color-muted-foreground)]">
            <CasualtySummary label="Attacker casualties" casualties={round.casualtiesAttacker} />
            <CasualtySummary label="Defender casualties" casualties={round.casualtiesDefender} />
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function BattleReportPage() {
  const { id } = useParams<{ id: string }>();
  const myUsername = useAuthStore((s) => s.username);

  const { data: report, isLoading, isError } = useBattle(id ?? '');

  // All rounds expanded by default
  const [collapsedRounds, setCollapsedRounds] = useState<Set<number>>(new Set());

  function toggleRound(roundNum: number) {
    setCollapsedRounds((prev) => {
      const next = new Set(prev);
      if (next.has(roundNum)) {
        next.delete(roundNum);
      } else {
        next.add(roundNum);
      }
      return next;
    });
  }

  function collapseAll() {
    if (report) {
      setCollapsedRounds(new Set(report.rounds.map((r) => r.roundNum)));
    }
  }

  function expandAll() {
    setCollapsedRounds(new Set());
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-6 w-48 animate-pulse rounded bg-[var(--color-muted)]" />
        <div className="h-40 animate-pulse rounded-lg bg-[var(--color-card)]" />
      </div>
    );
  }

  if (isError || !report) {
    return (
      <div className="space-y-4">
        <Link to="/battles" className="flex items-center gap-1 text-sm text-[var(--color-primary)] hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Battles
        </Link>
        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-8 text-center text-sm text-[var(--color-destructive)]">
          Failed to load battle report
        </div>
      </div>
    );
  }

  const resolvedDate = new Date(report.resolvedAt).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="space-y-4">
      <Link
        to="/battles"
        className="flex items-center gap-1 text-sm text-[var(--color-primary)] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Battles
      </Link>

      {/* Header card */}
      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
        <div className="mb-1 text-xs font-semibold uppercase tracking-widest text-[var(--color-muted-foreground)]">
          Battle Report
        </div>
        <h1 className="mb-3 text-lg font-bold text-[var(--color-foreground)]">
          <span className="text-red-400">{report.attackerUsername}</span>
          <span className="mx-2 text-[var(--color-muted-foreground)]">vs</span>
          <span className="text-blue-400">{report.defenderUsername ?? 'Barbarian'}</span>
        </h1>

        <div className="grid grid-cols-2 gap-x-8 gap-y-1.5 text-sm sm:grid-cols-4">
          <div>
            <span className="text-[var(--color-muted-foreground)]">Location: </span>
            <span className="font-medium">({report.targetX}, {report.targetY})</span>
          </div>
          <div>
            <span className="text-[var(--color-muted-foreground)]">Date: </span>
            <span className="font-medium">{resolvedDate}</span>
          </div>
          <div>
            <span className="text-[var(--color-muted-foreground)]">Outcome: </span>
            <span className={cn('font-bold', outcomeClass(report, myUsername))}>
              {outcomeLabel(report, myUsername)} — {outcomeHeadline(report)}
            </span>
          </div>
        </div>

        {/* Casualties summary */}
        <div className="mt-4 border-t border-[var(--color-border)] pt-4 text-sm">
          <p className="mb-1 font-semibold text-[var(--color-foreground)]">Total Casualties</p>
          <div className="space-y-0.5">
            <CasualtySummary label="Attacker" casualties={report.totalCasualties.attacker} />
            <CasualtySummary label="Defender" casualties={report.totalCasualties.defender} />
          </div>
        </div>

        {/* Loot */}
        <div className="mt-4 border-t border-[var(--color-border)] pt-4 text-sm">
          <span className="font-semibold text-[var(--color-foreground)]">Loot Captured: </span>
          <LootDisplay loot={report.loot} />
        </div>
      </div>

      {/* Rounds */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--color-foreground)]">
            Round-by-Round Log ({report.rounds.length} round{report.rounds.length !== 1 ? 's' : ''})
          </h2>
          <div className="flex gap-2 text-xs">
            <button
              type="button"
              onClick={expandAll}
              className="text-[var(--color-primary)] hover:underline"
            >
              Expand all
            </button>
            <span className="text-[var(--color-muted-foreground)]">/</span>
            <button
              type="button"
              onClick={collapseAll}
              className="text-[var(--color-primary)] hover:underline"
            >
              Collapse all
            </button>
          </div>
        </div>

        {report.rounds.length === 0 ? (
          <p className="text-sm text-[var(--color-muted-foreground)]">No round data available</p>
        ) : (
          report.rounds.map((round) => (
            <RoundDetail
              key={round.roundNum}
              round={round}
              isOpen={!collapsedRounds.has(round.roundNum)}
              onToggle={() => { toggleRound(round.roundNum); }}
            />
          ))
        )}
      </div>
    </div>
  );
}
