# Phase 10.5 Completion Log — Queue Page Completeness

**Completed:** 2026-03-26
**Status:** Done

---

## Changes Made

### Backend

**`src/queues/queue.service.ts`**
- Added `queueItemId` to the research item in `getQueue` response. The build item already included it; the research item was missing it, which prevented wiring a cancel button on the frontend.

**`src/military/military.service.ts`**
- Added `getTrainingQueue(playerId, cityId)` method. Queries `training_queue` joined with `unit_types`, returns the active `in_progress` training job (or `null`), with `queueItemId`, `unitSlug`, `count`, `ticksTotal`, `ticksRemaining`, `progressPct`, and `estimatedCompletionAt`.

**`src/military/military.controller.ts`**
- Added `GET /v1/cities/:cityId/train` endpoint backed by `getTrainingQueue`. Training jobs are under the military module (not the queue module), so this is a separate endpoint — Case B from the roadmap.

---

### Frontend

**`web/src/types/api.ts`**
- Added `TrainingQueueItem` interface (`queueItemId`, `unitSlug`, `count`, `ticksTotal`, `ticksRemaining`, `progressPct`, `estimatedCompletionAt`).
- Added `TrainingQueueResponse` interface (`training: TrainingQueueItem | null`).

**`web/src/api/client.ts`**
- Added `cancelResearch(cityId, queueItemId)` → `DELETE /v1/cities/:id/research/:queueItemId`.
- Added `getTrainingQueue(cityId)` → `GET /v1/cities/:id/train`.
- Imported `TrainingQueueResponse` from types.

**`web/src/hooks/api.hooks.ts`**
- Added `useCancelResearch()` mutation hook — mirrors `useCancelHeal`; invalidates `['queue', cityId]` and `['resources', cityId]` on success.
- Added `useTrainingQueue(cityId)` query hook — polls every 1 s (matches build/research queue polling frequency).
- Updated `useTrainUnits.onSuccess` to invalidate `['trainingQueue', cityId]` instead of `['queue', cityId]` (training enqueue no longer affects the build/research queue endpoint).

**`web/src/pages/QueuePage.tsx`**
- `ResearchQueueCard`: added `showCancelDialog` state, `useCancelResearch` mutation, a "Cancel Research" button on the active research display (same style/placement as "Cancel Build"), and a confirmation modal (mirrors `CancelDialog` pattern but inline).
- Added `TrainingQueueCard` component: fetches from `useTrainingQueue`, shows active training job (unit name, count, progress bar, ticks remaining) or "No units in training" idle state. No cancel button (no `DELETE /v1/cities/:id/train/:queueId` endpoint exists).
- Added `UNIT_LABELS` map and `unitLabel()` helper for human-readable unit names.
- Mounted `<TrainingQueueCard cityId={cityId} />` in the queue grid alongside build and research cards.

---

## Investigation Notes

- Training jobs are **NOT** included in `GET /v1/cities/:id/queue` (which only returns build + research). This is Case B from the roadmap spec.
- `DELETE /v1/cities/:id/train/:queueId` does **not** exist in the backend. Cancel button for training is omitted per spec; add in a future phase.
- The `DELETE /v1/cities/:id/research/:queueId` backend endpoint was already fully implemented in `queue.service.ts#cancelResearch` — it just had no frontend wiring.

---

## Definition of Done

- [x] `cancelResearch(cityId, queueId)` added to API client
- [x] `useCancelResearch()` mutation hook added
- [x] "Cancel Research" button appears on the active research job in QueuePage
- [x] Clicking "Cancel Research" calls `DELETE /v1/cities/:id/research/:queueId`
- [x] After cancel, the research card resets to idle state without page refresh
- [x] Training queue jobs are visible on the Queue page (new `TrainingQueueCard`)
- [x] Queue page with no active jobs shows clear idle state for each section
- [x] Build cancel and research start are unaffected
