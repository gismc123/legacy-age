import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth.store';
import { useQueue, useBuildings, useResources, useResearch, useCancelResearch, useTrainingQueue } from '@/hooks/api.hooks';
import { apiClient } from '@/api/client';
import { cn, formatResource } from '@/lib/utils';
import type { BuildingInfo, ResearchLevelItem, ResourceSet } from '@/types/api';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const BUILDING_LABELS: Record<string, string> = {
  farm: 'Farm',
  sawmill: 'Sawmill',
  quarry: 'Quarry',
  mine: 'Mine',
  barracks: 'Barracks',
  walls: 'Walls',
  warehouse: 'Warehouse',
};

function buildingLabel(type: string): string {
  return BUILDING_LABELS[type] ?? type.charAt(0).toUpperCase() + type.slice(1);
}

function CostBadge({ cost }: { cost: ResourceSet }) {
  const parts: string[] = [];
  if (cost.food > 0) parts.push(`${formatResource(cost.food)}F`);
  if (cost.wood > 0) parts.push(`${formatResource(cost.wood)}W`);
  if (cost.stone > 0) parts.push(`${formatResource(cost.stone)}S`);
  if (cost.iron > 0) parts.push(`${formatResource(cost.iron)}I`);
  if (cost.gold > 0) parts.push(`${formatResource(cost.gold)}G`);
  return <span>{parts.join(' ')}</span>;
}

function canAfford(cost: ResourceSet, resources: ResourceSet): boolean {
  return (
    resources.food >= cost.food &&
    resources.wood >= cost.wood &&
    resources.stone >= cost.stone &&
    resources.iron >= cost.iron &&
    resources.gold >= cost.gold
  );
}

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

// ---------------------------------------------------------------------------
// Cancel confirmation modal
// ---------------------------------------------------------------------------

interface CancelDialogProps {
  buildingName: string;
  onConfirm: () => void;
  onCancel: () => void;
  isPending: boolean;
}

function CancelDialog({ buildingName, onConfirm, onCancel, isPending }: CancelDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="w-full max-w-sm rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-6 shadow-2xl">
        <h3 className="mb-2 text-base font-semibold text-[var(--color-foreground)]">
          Cancel Build?
        </h3>
        <p className="mb-5 text-sm text-[var(--color-muted-foreground)]">
          Cancel the {buildingName} upgrade? You will receive a partial resource refund.
        </p>
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isPending}
            className="rounded-md border border-[var(--color-border)] px-4 py-1.5 text-sm text-[var(--color-foreground)] transition-colors hover:bg-[var(--color-muted)] disabled:opacity-50"
          >
            Keep Building
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isPending}
            className="rounded-md bg-[var(--color-destructive)] px-4 py-1.5 text-sm text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {isPending ? 'Cancelling…' : 'Confirm Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Build Queue Card
// ---------------------------------------------------------------------------

function BuildQueueCard({ cityId }: { cityId: string }) {
  const queryClient = useQueryClient();
  const [showCancelDialog, setShowCancelDialog] = useState(false);

  const { data: queue, isLoading: queueLoading } = useQueue(cityId);
  const { data: buildings, isLoading: buildingsLoading } = useBuildings(cityId);
  const { data: resources } = useResources(cityId);

  const startBuildMutation = useMutation({
    mutationFn: (buildingType: string) => apiClient.startBuild(cityId, buildingType),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['queue', cityId] });
      void queryClient.invalidateQueries({ queryKey: ['resources', cityId] });
    },
  });

  const cancelBuildMutation = useMutation({
    mutationFn: (queueItemId: string) => apiClient.cancelBuild(cityId, queueItemId),
    onSuccess: () => {
      setShowCancelDialog(false);
      void queryClient.invalidateQueries({ queryKey: ['queue', cityId] });
      void queryClient.invalidateQueries({ queryKey: ['resources', cityId] });
    },
  });

  const activeBuild = queue?.build ?? null;
  const loading = queueLoading || buildingsLoading;

  return (
    <>
      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
        <h2 className="mb-4 text-sm font-semibold text-[var(--color-foreground)]">Build Queue</h2>

        {loading ? (
          <div className="space-y-3">
            <div className="h-4 animate-pulse rounded bg-[var(--color-muted)]" />
            <div className="h-3 w-3/4 animate-pulse rounded bg-[var(--color-muted)]" />
          </div>
        ) : activeBuild ? (
          /* Active build — show progress */
          <div className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="font-medium">
                Upgrading: {buildingLabel(activeBuild.buildingType ?? '')} → Level {activeBuild.targetLevel}
              </span>
              <span className="text-[var(--color-muted-foreground)]">
                {activeBuild.progressPct.toFixed(1)}%
              </span>
            </div>
            <ProgressBar pct={activeBuild.progressPct} />
            <p className="text-xs text-[var(--color-muted-foreground)]">
              Remaining: {activeBuild.ticksRemaining} tick{activeBuild.ticksRemaining !== 1 ? 's' : ''}{' '}
              (~{activeBuild.ticksRemaining}s)
            </p>
            <button
              type="button"
              onClick={() => { setShowCancelDialog(true); }}
              className="mt-1 rounded-md border border-[var(--color-destructive)] px-3 py-1 text-xs text-[var(--color-destructive)] transition-colors hover:bg-[var(--color-destructive)] hover:text-white"
            >
              Cancel Build
            </button>
          </div>
        ) : (
          /* Slot available — show upgradeable buildings */
          <div className="space-y-2">
            <p className="mb-3 text-xs text-[var(--color-muted-foreground)]">
              Slot available — choose an upgrade:
            </p>
            {buildings && buildings.length > 0 ? (
              buildings
                .filter((b) => b.level < b.maxLevel)
                .map((b: BuildingInfo) => {
                  const affordable = resources && b.nextLevelCost
                    ? canAfford(b.nextLevelCost, resources)
                    : true;
                  const isSending = startBuildMutation.isPending &&
                    startBuildMutation.variables === b.buildingType;

                  return (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-3 rounded-md border border-[var(--color-border)] px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="text-sm font-medium">{buildingLabel(b.buildingType)}</span>
                        <span className="ml-2 text-xs text-[var(--color-muted-foreground)]">
                          Lv{b.level} → Lv{b.level + 1}
                        </span>
                        {b.nextLevelDurationTicks !== undefined && (
                          <span className="ml-2 text-xs text-[var(--color-muted-foreground)]">
                            {b.nextLevelDurationTicks}s
                          </span>
                        )}
                        {b.nextLevelCost && (
                          <span className="ml-2 text-xs text-[var(--color-muted-foreground)]">
                            <CostBadge cost={b.nextLevelCost} />
                          </span>
                        )}
                      </div>
                      <div className="group relative">
                        <button
                          type="button"
                          disabled={!affordable || startBuildMutation.isPending}
                          onClick={() => { startBuildMutation.mutate(b.buildingType); }}
                          className={cn(
                            'rounded px-3 py-1 text-xs font-medium transition-colors',
                            affordable
                              ? 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)] hover:opacity-90 disabled:opacity-50'
                              : 'cursor-not-allowed bg-[var(--color-muted)] text-[var(--color-muted-foreground)]',
                          )}
                        >
                          {isSending ? 'Starting…' : 'Upgrade'}
                        </button>
                        {!affordable && b.nextLevelCost && resources && (
                          <div className="pointer-events-none absolute bottom-full right-0 mb-1 hidden w-48 rounded border border-[var(--color-border)] bg-[var(--color-card)] px-2 py-1 text-xs text-[var(--color-muted-foreground)] shadow-lg group-hover:block">
                            Insufficient resources
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
            ) : (
              <p className="text-sm text-[var(--color-muted-foreground)]">
                All buildings at max level
              </p>
            )}
            {startBuildMutation.isError && (
              <p className="text-xs text-[var(--color-destructive)]">
                {startBuildMutation.error instanceof Error
                  ? startBuildMutation.error.message
                  : 'Failed to start build'}
              </p>
            )}
          </div>
        )}
      </div>

      {showCancelDialog && activeBuild && (
        <CancelDialog
          buildingName={buildingLabel(activeBuild.buildingType ?? '')}
          onConfirm={() => { cancelBuildMutation.mutate(activeBuild.queueItemId); }}
          onCancel={() => { setShowCancelDialog(false); }}
          isPending={cancelBuildMutation.isPending}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Research Queue Card
// ---------------------------------------------------------------------------

function ResearchQueueCard({ cityId }: { cityId: string }) {
  const queryClient = useQueryClient();
  const [showCancelDialog, setShowCancelDialog] = useState(false);

  const { data: queue, isLoading: queueLoading } = useQueue(cityId);
  const { data: research, isLoading: researchLoading } = useResearch(cityId);
  const { data: resources } = useResources(cityId);

  const startResearchMutation = useMutation({
    mutationFn: (researchType: string) => apiClient.startResearch(cityId, researchType),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['queue', cityId] });
      void queryClient.invalidateQueries({ queryKey: ['resources', cityId] });
    },
  });

  const cancelResearchMutation = useCancelResearch();

  const activeResearch = queue?.research ?? null;
  const loading = queueLoading || researchLoading;

  return (
    <>
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
      <h2 className="mb-4 text-sm font-semibold text-[var(--color-foreground)]">Research Queue</h2>

      {loading ? (
        <div className="space-y-3">
          <div className="h-4 animate-pulse rounded bg-[var(--color-muted)]" />
          <div className="h-3 w-3/4 animate-pulse rounded bg-[var(--color-muted)]" />
        </div>
      ) : activeResearch ? (
        <div className="space-y-3">
          <div className="flex justify-between text-sm">
            <span className="font-medium capitalize">
              {activeResearch.researchType} → Level {activeResearch.targetLevel}
            </span>
            <span className="text-[var(--color-muted-foreground)]">
              {activeResearch.progressPct.toFixed(1)}%
            </span>
          </div>
          <ProgressBar pct={activeResearch.progressPct} />
          <p className="text-xs text-[var(--color-muted-foreground)]">
            Remaining: {activeResearch.ticksRemaining} tick{activeResearch.ticksRemaining !== 1 ? 's' : ''}
          </p>
          <button
            type="button"
            onClick={() => { setShowCancelDialog(true); }}
            className="mt-1 rounded-md border border-[var(--color-destructive)] px-3 py-1 text-xs text-[var(--color-destructive)] transition-colors hover:bg-[var(--color-destructive)] hover:text-white"
          >
            Cancel Research
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="mb-3 text-xs text-[var(--color-muted-foreground)]">
            Slot available — choose research:
          </p>
          {research && research.length > 0 ? (
            research
              .filter((r: ResearchLevelItem) => r.level < r.maxLevel)
              .map((r: ResearchLevelItem) => {
                const affordable = resources && r.nextLevelCost
                  ? canAfford(r.nextLevelCost, resources)
                  : true;
                const isSending = startResearchMutation.isPending &&
                  startResearchMutation.variables === r.slug;

                return (
                  <div
                    key={r.slug}
                    className="flex items-center justify-between gap-3 rounded-md border border-[var(--color-border)] px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="text-sm font-medium">{r.label}</span>
                      <span className="ml-2 text-xs text-[var(--color-muted-foreground)]">
                        Lv{r.level} → Lv{r.level + 1}
                      </span>
                      {r.nextLevelDurationTicks !== undefined && (
                        <span className="ml-2 text-xs text-[var(--color-muted-foreground)]">
                          {r.nextLevelDurationTicks}s
                        </span>
                      )}
                      {r.nextLevelCost && (
                        <span className="ml-2 text-xs text-[var(--color-muted-foreground)]">
                          <CostBadge cost={r.nextLevelCost} />
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!affordable || startResearchMutation.isPending}
                      onClick={() => { startResearchMutation.mutate(r.slug); }}
                      className={cn(
                        'rounded px-3 py-1 text-xs font-medium transition-colors',
                        affordable
                          ? 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)] hover:opacity-90 disabled:opacity-50'
                          : 'cursor-not-allowed bg-[var(--color-muted)] text-[var(--color-muted-foreground)]',
                      )}
                    >
                      {isSending ? 'Starting…' : 'Research'}
                    </button>
                  </div>
                );
              })
          ) : (
            <p className="text-sm text-[var(--color-muted-foreground)]">
              All research at max level
            </p>
          )}
          {startResearchMutation.isError && (
            <p className="text-xs text-[var(--color-destructive)]">
              {startResearchMutation.error instanceof Error
                ? startResearchMutation.error.message
                : 'Failed to start research'}
            </p>
          )}
        </div>
      )}
    </div>

    {showCancelDialog && activeResearch && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
        <div className="w-full max-w-sm rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-6 shadow-2xl">
          <h3 className="mb-2 text-base font-semibold text-[var(--color-foreground)]">
            Cancel Research?
          </h3>
          <p className="mb-5 text-sm text-[var(--color-muted-foreground)]">
            Cancel the {activeResearch.researchType} research? You will receive a partial resource refund.
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => { setShowCancelDialog(false); }}
              disabled={cancelResearchMutation.isPending}
              className="rounded-md border border-[var(--color-border)] px-4 py-1.5 text-sm text-[var(--color-foreground)] transition-colors hover:bg-[var(--color-muted)] disabled:opacity-50"
            >
              Keep Researching
            </button>
            <button
              type="button"
              onClick={() => {
                cancelResearchMutation.mutate(activeResearch.queueItemId, {
                  onSuccess: () => { setShowCancelDialog(false); },
                });
              }}
              disabled={cancelResearchMutation.isPending}
              className="rounded-md bg-[var(--color-destructive)] px-4 py-1.5 text-sm text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {cancelResearchMutation.isPending ? 'Cancelling…' : 'Confirm Cancel'}
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Training Queue Card
// ---------------------------------------------------------------------------

const UNIT_LABELS: Record<string, string> = {
  militia: 'Militia',
  swordsman: 'Swordsman',
  pikeman: 'Pikeman',
  cavalry: 'Cavalry',
  archer: 'Archer',
  crossbow: 'Crossbow',
  catapult: 'Catapult',
};

function unitLabel(slug: string): string {
  return UNIT_LABELS[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1);
}

function TrainingQueueCard({ cityId }: { cityId: string }) {
  const { data, isLoading } = useTrainingQueue(cityId);
  const activeTraining = data?.training ?? null;

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
      <h2 className="mb-4 text-sm font-semibold text-[var(--color-foreground)]">Training Queue</h2>

      {isLoading ? (
        <div className="space-y-3">
          <div className="h-4 animate-pulse rounded bg-[var(--color-muted)]" />
          <div className="h-3 w-3/4 animate-pulse rounded bg-[var(--color-muted)]" />
        </div>
      ) : activeTraining ? (
        <div className="space-y-3">
          <div className="flex justify-between text-sm">
            <span className="font-medium">
              Training {activeTraining.count}× {unitLabel(activeTraining.unitSlug)}
            </span>
            <span className="text-[var(--color-muted-foreground)]">
              {activeTraining.progressPct.toFixed(1)}%
            </span>
          </div>
          <ProgressBar pct={activeTraining.progressPct} />
          <p className="text-xs text-[var(--color-muted-foreground)]">
            Remaining: {activeTraining.ticksRemaining} tick{activeTraining.ticksRemaining !== 1 ? 's' : ''}{' '}
            (~{activeTraining.ticksRemaining}s)
          </p>
        </div>
      ) : (
        <p className="text-sm text-[var(--color-muted-foreground)]">No units in training</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function QueuePage() {
  const cityId = useAuthStore((s) => s.cityId);

  if (!cityId) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-[var(--color-muted-foreground)]">
        Loading city data…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-[var(--color-foreground)]">Queue</h1>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BuildQueueCard cityId={cityId} />
        <ResearchQueueCard cityId={cityId} />
        <TrainingQueueCard cityId={cityId} />
      </div>
    </div>
  );
}
