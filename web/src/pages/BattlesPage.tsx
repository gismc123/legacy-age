import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '@/store/auth.store';
import { useBattles, useMyBattles } from '@/hooks/api.hooks';
import { cn, formatResource } from '@/lib/utils';
import type { BattleReport } from '@/types/api';

// ---------------------------------------------------------------------------
// Outcome helpers
// ---------------------------------------------------------------------------

type OutcomeFilter = 'all' | 'victories' | 'defeats' | 'draws' | 'retreats';

function getOutcomeBadgeClass(outcome: BattleReport['outcome']): string {
  switch (outcome) {
    case 'attacker_victory': return 'bg-green-900/60 text-green-300';
    case 'defender_victory': return 'bg-red-900/60 text-red-300';
    case 'draw': return 'bg-yellow-900/60 text-yellow-300';
    case 'retreat': return 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)]';
  }
}

function getOutcomeLetter(outcome: BattleReport['outcome']): string {
  switch (outcome) {
    case 'attacker_victory': return 'V';
    case 'defender_victory': return 'D';
    case 'draw': return '=';
    case 'retreat': return 'R';
  }
}

function matchesFilter(
  battle: BattleReport,
  filter: OutcomeFilter,
  myUsername: string | null,
): boolean {
  if (filter === 'all') return true;
  const iAmAttacker = battle.attackerUsername === myUsername;
  const iWon =
    (iAmAttacker && battle.outcome === 'attacker_victory') ||
    (!iAmAttacker && battle.outcome === 'defender_victory');
  const iLost =
    (iAmAttacker && battle.outcome === 'defender_victory') ||
    (!iAmAttacker && battle.outcome === 'attacker_victory');

  switch (filter) {
    case 'victories': return iWon;
    case 'defeats': return iLost;
    case 'draws': return battle.outcome === 'draw';
    case 'retreats': return battle.outcome === 'retreat';
    default: return true;
  }
}

function totalLootValue(loot: BattleReport['loot']): number {
  return loot.food + loot.wood + loot.stone + loot.iron + loot.gold;
}

// ---------------------------------------------------------------------------
// BattleRow
// ---------------------------------------------------------------------------

function BattleRow({
  battle,
  myUsername,
}: {
  battle: BattleReport;
  myUsername: string | null;
}) {
  const opponent =
    battle.attackerUsername === myUsername
      ? (battle.defenderUsername ?? 'Barbarian')
      : battle.attackerUsername;
  const date = new Date(battle.resolvedAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const loot = totalLootValue(battle.loot);
  const outcome = battle.outcome;

  return (
    <tr className="border-b border-[var(--color-border)]/50 text-sm transition-colors hover:bg-[var(--color-muted)]/30">
      <td className="py-3 pl-4 pr-3">
        <span className={cn(
          'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold',
          getOutcomeBadgeClass(outcome),
        )}>
          {getOutcomeLetter(outcome)}
        </span>
      </td>
      <td className="py-3 pr-3 text-[var(--color-muted-foreground)]">{date}</td>
      <td className="py-3 pr-3 font-medium text-[var(--color-foreground)]">{opponent}</td>
      <td className="py-3 pr-3 text-[var(--color-muted-foreground)]">
        ({battle.targetX}, {battle.targetY})
      </td>
      <td className="py-3 pr-3 text-[var(--color-muted-foreground)]">
        Round {battle.roundsFought}
      </td>
      <td className="py-3 pr-3">
        {loot > 0 ? (
          <span className="text-yellow-400">{formatResource(loot)} loot</span>
        ) : (
          <span className="text-[var(--color-muted-foreground)]">No loot</span>
        )}
      </td>
      <td className="py-3 pr-4">
        <Link
          to={`/battles/${battle.battleId}`}
          className="rounded bg-[var(--color-muted)] px-2 py-1 text-xs text-[var(--color-foreground)] hover:bg-[var(--color-primary)] hover:text-[var(--color-primary-foreground)] transition-colors"
        >
          View Report
        </Link>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

const TABS: { id: OutcomeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'victories', label: 'Victories' },
  { id: 'defeats', label: 'Defeats' },
  { id: 'draws', label: 'Draws' },
  { id: 'retreats', label: 'Retreats' },
];

const PAGE_SIZE = 20;

type SourceTab = 'city' | 'all';

export default function BattlesPage() {
  const cityId = useAuthStore((s) => s.cityId);
  const myUsername = useAuthStore((s) => s.username);
  const [sourceTab, setSourceTab] = useState<SourceTab>('city');
  const [activeTab, setActiveTab] = useState<OutcomeFilter>('all');
  const [page, setPage] = useState(1);

  const cityQuery = useBattles(cityId ?? '', { page, limit: PAGE_SIZE });
  const allQuery = useMyBattles(page, PAGE_SIZE);

  const { data, isLoading, isError } =
    sourceTab === 'city' ? cityQuery : allQuery;

  // Client-side filter within current page results
  const filteredItems = (data?.items ?? []).filter((b) => matchesFilter(b, activeTab, myUsername));

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 1;

  if (!cityId) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-[var(--color-muted-foreground)]">
        Loading city data…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-[var(--color-foreground)]">Battles</h1>

      {/* Source tabs — This City vs All Cities */}
      <div className="flex gap-1 border-b border-[var(--color-border)]">
        {(['city', 'all'] as SourceTab[]).map((src) => (
          <button
            key={src}
            type="button"
            onClick={() => { setSourceTab(src); setPage(1); }}
            className={cn(
              'px-4 py-2 text-sm font-medium transition-colors',
              sourceTab === src
                ? 'border-b-2 border-[var(--color-primary)] text-[var(--color-primary)]'
                : 'text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]',
            )}
          >
            {src === 'city' ? 'This City' : 'All Cities'}
          </button>
        ))}
      </div>

      {/* Outcome filter tabs */}
      <div className="flex gap-1 border-b border-[var(--color-border)]">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => { setActiveTab(tab.id); setPage(1); }}
            className={cn(
              'px-4 py-2 text-sm font-medium transition-colors',
              activeTab === tab.id
                ? 'border-b-2 border-[var(--color-primary)] text-[var(--color-primary)]'
                : 'text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)]">
        {isLoading ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-4 animate-pulse rounded bg-[var(--color-muted)]" />
            ))}
          </div>
        ) : isError ? (
          <div className="p-6 text-center text-sm text-[var(--color-destructive)]">
            Failed to load battle history
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--color-muted-foreground)]">
            No battles found
          </div>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-[var(--color-border)] text-left text-xs text-[var(--color-muted-foreground)]">
                <th className="pb-2 pl-4 pr-3 pt-3 font-medium">Result</th>
                <th className="pb-2 pr-3 pt-3 font-medium">Date</th>
                <th className="pb-2 pr-3 pt-3 font-medium">Opponent</th>
                <th className="pb-2 pr-3 pt-3 font-medium">Location</th>
                <th className="pb-2 pr-3 pt-3 font-medium">Rounds</th>
                <th className="pb-2 pr-3 pt-3 font-medium">Loot</th>
                <th className="pb-2 pr-4 pt-3 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((battle) => (
                <BattleRow key={battle.battleId} battle={battle} myUsername={myUsername} />
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => { setPage((p) => p - 1); }}
            className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs disabled:opacity-40 hover:bg-[var(--color-muted)]"
          >
            Previous
          </button>
          <span className="text-xs text-[var(--color-muted-foreground)]">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => { setPage((p) => p + 1); }}
            className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs disabled:opacity-40 hover:bg-[var(--color-muted)]"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
