import { Link } from 'react-router-dom';
import { useAuthStore } from '@/store/auth.store';
import { useGameStore } from '@/store/game.store';
import { useQueue, useMarches, useCities, useResources, useBuildings, useArmy, useBattles } from '@/hooks/api.hooks';
import { cn, formatResource } from '@/lib/utils';
import type { Notification } from '@/store/game.store';

const NOTIFICATION_LABELS: Record<string, string> = {
  build_complete: 'Build Complete',
  research_complete: 'Research Complete',
  battle_report: 'Battle Report',
  march_returned: 'March Returned',
};

function ProgressBar({ pct }: { pct: number }) {
  return (
    <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--color-muted)]">
      <div
        className="h-full bg-[var(--color-primary)] transition-all duration-1000"
        style={{ width: `${Math.min(100, pct)}%` }}
      />
    </div>
  );
}

function NotificationItem({ n }: { n: Notification }) {
  const markSeen = useGameStore((s) => s.markNotificationSeen);
  return (
    <button
      type="button"
      onClick={() => { markSeen(n.id); }}
      className={cn(
        'flex w-full items-start gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-[var(--color-muted)]',
        !n.seenAt && 'bg-[var(--color-primary)]/10',
      )}
    >
      <span className="shrink-0 rounded bg-[var(--color-muted)] px-1.5 py-0.5 text-xs font-medium text-[var(--color-muted-foreground)]">
        {NOTIFICATION_LABELS[n.type] ?? n.type}
      </span>
      <span className="text-[var(--color-foreground)]">{n.message}</span>
      {!n.seenAt && (
        <span className="ml-auto mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--color-primary)]" />
      )}
    </button>
  );
}

// Quick-action card shown when there's nothing happening
function QuickActionCard({
  title,
  description,
  linkTo,
  linkLabel,
  highlight,
}: {
  title: string;
  description: string;
  linkTo: string;
  linkLabel: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        'rounded-lg border p-4',
        highlight
          ? 'border-[var(--color-primary)]/50 bg-[var(--color-primary)]/10'
          : 'border-[var(--color-border)] bg-[var(--color-card)]',
      )}
    >
      <p className="text-sm font-semibold text-[var(--color-foreground)]">{title}</p>
      <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">{description}</p>
      <Link
        to={linkTo}
        className={cn(
          'mt-3 inline-block rounded-md px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-90',
          highlight
            ? 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)]'
            : 'border border-[var(--color-border)] text-[var(--color-foreground)] hover:bg-[var(--color-muted)]',
        )}
      >
        {linkLabel} →
      </Link>
    </div>
  );
}

function ResourceSnapshot({ cityId }: { cityId: string }) {
  const { data: resources } = useResources(cityId);
  if (!resources) return null;

  const items = [
    { label: 'Food', value: resources.food, rate: resources.perTick.food },
    { label: 'Wood', value: resources.wood, rate: resources.perTick.wood },
    { label: 'Stone', value: resources.stone, rate: resources.perTick.stone },
    { label: 'Iron', value: resources.iron, rate: resources.perTick.iron },
    { label: 'Gold', value: resources.gold, rate: resources.perTick.gold },
  ];

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
      <h2 className="mb-3 text-sm font-semibold text-[var(--color-foreground)]">Resources</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {items.map((r) => (
          <div key={r.label} className="rounded-md bg-[var(--color-muted)]/50 px-2 py-2 text-center">
            <p className="text-xs text-[var(--color-muted-foreground)]">{r.label}</p>
            <p className="mt-0.5 text-sm font-medium text-[var(--color-foreground)]">
              {formatResource(r.value)}
            </p>
            <p className="text-[10px] text-[var(--color-muted-foreground)]">
              +{r.rate.toFixed(1)}/t
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function BuildingsSnapshot({ cityId }: { cityId: string }) {
  const { data: buildings } = useBuildings(cityId);
  if (!buildings || buildings.length === 0) return null;

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[var(--color-foreground)]">Buildings</h2>
        <Link to="/queue" className="text-xs text-[var(--color-primary)] hover:underline">
          Upgrade →
        </Link>
      </div>
      <div className="flex flex-wrap gap-2">
        {buildings.map((b) => (
          <div
            key={b.id}
            className="flex items-center gap-1.5 rounded-md border border-[var(--color-border)] px-2.5 py-1.5"
          >
            <span className="text-xs font-medium capitalize text-[var(--color-foreground)]">
              {b.buildingType}
            </span>
            <span className="rounded bg-[var(--color-muted)] px-1 py-0.5 text-[10px] font-bold text-[var(--color-muted-foreground)]">
              Lv{b.level}
            </span>
            {b.level < b.maxLevel && (
              <span className="text-[10px] text-[var(--color-primary)]">↑ upgradeable</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const cityId = useAuthStore((s) => s.cityId);
  const username = useAuthStore((s) => s.username);
  const currentTick = useGameStore((s) => s.currentTick);
  const { data: cities } = useCities();
  const { data: queue, isLoading: queueLoading } = useQueue(cityId ?? '');
  const { data: marches, isLoading: marchesLoading } = useMarches(cityId ?? '');
  const { data: army } = useArmy(cityId ?? '');
  const { data: battles } = useBattles(cityId ?? '');
  const notifications = useGameStore((s) => s.notifications);

  const city = cities?.[0];
  const activeMarches = marches?.filter((m) => m.phase !== 'completed') ?? [];
  const recentNotifications = notifications.slice(0, 5);

  const hasActiveBuild = !!queue?.build;
  const hasActiveResearch = !!queue?.research;
  const nothingActive = !hasActiveBuild && !hasActiveResearch && activeMarches.length === 0;

  const totalUnits = army ? Object.values(army).reduce((sum, n) => sum + n, 0) : null;
  const tickDisplay = currentTick === null ? '–' : currentTick;

  return (
    <div className="space-y-4">
      {/* Welcome banner */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold text-[var(--color-foreground)]">
            Welcome back, {username ?? 'Commander'}. It&apos;s Tick #{tickDisplay}.
          </h1>
          {city && (
            <p className="text-xs text-[var(--color-muted-foreground)]">
              {city.name} · ({city.coordX}, {city.coordY})
              {city.isCapital && ' · Capital City'}
            </p>
          )}
        </div>
        {city && (
          <Link
            to="/map"
            className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium text-[var(--color-muted-foreground)] transition-colors hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)]"
          >
            View on Map
          </Link>
        )}
      </div>

      {/* Summary cards */}
      {cityId && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {/* Army */}
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
            <p className="text-xs text-[var(--color-muted-foreground)]">Army</p>
            <p className="mt-1 text-lg font-bold text-[var(--color-foreground)]">
              {totalUnits === null ? '…' : totalUnits.toLocaleString()}
            </p>
            <p className="text-xs text-[var(--color-muted-foreground)]">total units in garrison</p>
          </div>

          {/* Marches */}
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
            <p className="text-xs text-[var(--color-muted-foreground)]">Marches</p>
            <p className="mt-1 text-lg font-bold text-[var(--color-foreground)]">
              {activeMarches.length}
            </p>
            <p className="text-xs text-[var(--color-muted-foreground)]">
              {activeMarches.length === 1 ? 'march active' : activeMarches.length === 0 ? 'no active marches' : 'marches active'}
            </p>
          </div>

          {/* Research */}
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
            <p className="text-xs text-[var(--color-muted-foreground)]">Research</p>
            {queue?.research ? (
              <>
                <p className="mt-1 text-sm font-bold capitalize text-[var(--color-foreground)]">
                  {queue.research.researchType}
                </p>
                <p className="text-xs text-[var(--color-muted-foreground)]">
                  {queue.research.progressPct.toFixed(1)}% complete
                </p>
              </>
            ) : (
              <>
                <p className="mt-1 text-lg font-bold text-[var(--color-foreground)]">—</p>
                <p className="text-xs text-[var(--color-muted-foreground)]">no research active</p>
              </>
            )}
          </div>

          {/* Battles */}
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
            <p className="text-xs text-[var(--color-muted-foreground)]">Battles</p>
            <p className="mt-1 text-lg font-bold text-[var(--color-foreground)]">
              {battles === undefined ? '…' : battles.total}
            </p>
            <p className="text-xs text-[var(--color-muted-foreground)]">
              {battles?.total === 0 ? 'no recent battles' : 'battle reports'}
            </p>
          </div>
        </div>
      )}

      {/* No city state */}
      {!city && !cityId && (
        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-6 text-center">
          <p className="text-sm text-[var(--color-muted-foreground)]">Loading your city data…</p>
        </div>
      )}

      {/* Resources snapshot */}
      {cityId && <ResourceSnapshot cityId={cityId} />}

      {/* Quick actions — shown when the player has nothing active */}
      {cityId && nothingActive && !queueLoading && !marchesLoading && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted-foreground)]">
            What to do next
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <QuickActionCard
              title="Upgrade a Building"
              description="Upgrading your Farm, Sawmill, Quarry, or Mine increases resource production every tick."
              linkTo="/queue"
              linkLabel="Open Build Queue"
              highlight
            />
            <QuickActionCard
              title="Research a Technology"
              description="Research improves combat, economy, and logistics. Start your first research now."
              linkTo="/queue"
              linkLabel="Open Research Queue"
            />
            <QuickActionCard
              title="Explore the Map"
              description="Your city is near the world center. Find barbarian camps (orange dots) to raid for loot."
              linkTo="/map"
              linkLabel="Open World Map"
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Left column: Queue + Marches */}
        <div className="space-y-4 lg:col-span-2">
          {/* Build Queue */}
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--color-foreground)]">Build Queue</h2>
              <Link to="/queue" className="text-xs text-[var(--color-primary)] hover:underline">
                Manage →
              </Link>
            </div>
            {queueLoading ? (
              <div className="space-y-2">
                <div className="h-3 animate-pulse rounded bg-[var(--color-muted)]" />
                <div className="h-3 w-2/3 animate-pulse rounded bg-[var(--color-muted)]" />
              </div>
            ) : (
              <>
                {queue?.build ? (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span className="font-medium capitalize">{queue.build.buildingType} → Lv{queue.build.targetLevel}</span>
                      <span className="text-[var(--color-muted-foreground)]">
                        {queue.build.progressPct.toFixed(1)}%
                      </span>
                    </div>
                    <ProgressBar pct={queue.build.progressPct} />
                    <p className="text-xs text-[var(--color-muted-foreground)]">
                      {queue.build.ticksRemaining} tick{queue.build.ticksRemaining !== 1 ? 's' : ''} remaining
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-[var(--color-muted-foreground)]">No active build</p>
                    <Link
                      to="/queue"
                      className="rounded bg-[var(--color-primary)] px-2.5 py-1 text-xs text-[var(--color-primary-foreground)] hover:opacity-90"
                    >
                      Start build
                    </Link>
                  </div>
                )}
                <div className="mt-3 border-t border-[var(--color-border)] pt-3">
                  <p className="text-xs text-[var(--color-muted-foreground)]">Research</p>
                  {queue?.research ? (
                    <div className="mt-1.5 space-y-1.5">
                      <div className="flex justify-between text-sm">
                        <span className="font-medium capitalize">{queue.research.researchType} → Lv{queue.research.targetLevel}</span>
                        <span className="text-[var(--color-muted-foreground)]">
                          {queue.research.progressPct.toFixed(1)}%
                        </span>
                      </div>
                      <ProgressBar pct={queue.research.progressPct} />
                    </div>
                  ) : (
                    <div className="mt-1 flex items-center justify-between">
                      <p className="text-sm text-[var(--color-muted-foreground)]">No active research</p>
                      <Link
                        to="/queue"
                        className="rounded border border-[var(--color-border)] px-2.5 py-1 text-xs text-[var(--color-foreground)] hover:bg-[var(--color-muted)]"
                      >
                        Start research
                      </Link>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Active Marches */}
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--color-foreground)]">
                Active Marches
                {activeMarches.length > 0 && (
                  <span className="ml-1.5 rounded-full bg-[var(--color-primary)] px-1.5 py-0.5 text-xs text-[var(--color-primary-foreground)]">
                    {activeMarches.length}
                  </span>
                )}
              </h2>
              <Link to="/army" className="text-xs text-[var(--color-primary)] hover:underline">
                Army →
              </Link>
            </div>
            {marchesLoading ? (
              <div className="space-y-2">
                <div className="h-3 animate-pulse rounded bg-[var(--color-muted)]" />
                <div className="h-3 w-3/4 animate-pulse rounded bg-[var(--color-muted)]" />
              </div>
            ) : activeMarches.length === 0 ? (
              <div className="flex items-center justify-between">
                <p className="text-sm text-[var(--color-muted-foreground)]">No active marches</p>
                <Link
                  to="/army"
                  className="rounded border border-[var(--color-border)] px-2.5 py-1 text-xs text-[var(--color-foreground)] hover:bg-[var(--color-muted)]"
                >
                  Send march
                </Link>
              </div>
            ) : (
              <ul className="space-y-2">
                {activeMarches.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 text-sm">
                    <span className={cn(
                      'shrink-0 rounded px-1.5 py-0.5 text-xs font-medium',
                      m.phase === 'outgoing'
                        ? 'bg-blue-900/50 text-blue-300'
                        : 'bg-green-900/50 text-green-300',
                    )}>
                      {m.phase === 'outgoing' ? '→' : '←'}
                    </span>
                    <span>
                      ({m.targetX}, {m.targetY})
                    </span>
                    <span className="text-[var(--color-muted-foreground)]">
                      arriving in {m.ticksRemaining} tick{m.ticksRemaining !== 1 ? 's' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Buildings snapshot */}
          {cityId && <BuildingsSnapshot cityId={cityId} />}
        </div>

        {/* Right column: Notifications */}
        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--color-foreground)]">
            Recent Events
          </h2>
          {recentNotifications.length === 0 ? (
            <div className="space-y-3">
              <p className="text-sm text-[var(--color-muted-foreground)]">No recent events</p>
              <div className="border-t border-[var(--color-border)] pt-3">
                <p className="mb-2 text-xs text-[var(--color-muted-foreground)]">Quick links</p>
                <nav className="space-y-1">
                  {[
                    { to: '/queue', label: 'Build Queue' },
                    { to: '/map', label: 'World Map' },
                    { to: '/army', label: 'Army & Marches' },
                    { to: '/battles', label: 'Battle Reports' },
                    { to: '/settings', label: 'Settings' },
                  ].map(({ to, label }) => (
                    <Link
                      key={to}
                      to={to}
                      className="flex items-center justify-between rounded-md px-2 py-1.5 text-xs text-[var(--color-muted-foreground)] transition-colors hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)]"
                    >
                      {label}
                      <span>→</span>
                    </Link>
                  ))}
                </nav>
              </div>
            </div>
          ) : (
            <ul className="space-y-1">
              {recentNotifications.map((n) => (
                <li key={n.id}>
                  <NotificationItem n={n} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
