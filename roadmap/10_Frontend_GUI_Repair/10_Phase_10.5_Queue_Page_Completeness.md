# Phase 10.5 — Queue Page Completeness
### Sub-Phase of: 10 Frontend GUI Repair
### Add Research Cancel, Show Training Jobs, and Unify Queue Display

**Sub-Phase Status:** Complete
**Depends On:** Phase 10.3 (introduces training queue entries that now need to appear in QueuePage)
**Blocks:** Nothing — standalone improvement

---

## Prerequisite State

- [x] Phase 10.3 complete (training jobs exist in the queue)
- [x] Backend `DELETE /v1/cities/:id/research/:queueId` confirmed working
- [x] Backend `GET /v1/cities/:id/queue` response shape confirmed — does it include
  training jobs, or only build and research jobs? (Read `src/queues/queue.service.ts`)

---

## Scope

The Queue page (`QueuePage.tsx`) has two gaps:

1. **Research cancel is missing.** The build queue card has a Cancel button wired to
   `DELETE /v1/cities/:id/build/:queueId`. The research queue card has a progress bar
   and a "Start Research" form, but no cancel button. The backend endpoint
   `DELETE /v1/cities/:id/research/:queueId` exists and is unused.

2. **Training jobs are invisible.** After Phase 10.3, players can enqueue unit training.
   If the `GET /v1/cities/:id/queue` endpoint returns training jobs, they must be
   displayed. If training jobs are returned under a separate endpoint, a third card
   must be added to the Queue page.

This phase fixes both gaps and verifies the full queue state is visible at a glance.

---

## Issue 1 — Research Cancel Button Missing

### Current State

`ResearchQueueCard` in `QueuePage.tsx`:
```
- Shows active research: tech name + progress bar + "completes at" time
- Shows "Start Research" form below
- NO cancel button
```

### Fix

Add a Cancel button to the active-research display in `ResearchQueueCard` (or its
equivalent section), following the exact same pattern as the build queue cancel:

```
1. Add cancelResearch(cityId, queueId) to apiClient
2. Add useCancelResearch() mutation hook (mirrors useCancelBuild)
3. In the research queue display section:
   IF there is an active research job AND its completesAt is in the future:
     Render "Cancel Research" button
   On click: call mutation, on success invalidate ['research', cityId]
```

The Cancel button should be visually consistent with the existing "Cancel Build" button
— same style, placement (top-right of the active-job card), and destructive variant.

### Files Changed

| File | Change |
|---|---|
| `web/src/api/client.ts` | Add `cancelResearch(cityId, queueId)` → `DELETE /v1/cities/:id/research/:queueId` |
| `web/src/api/hooks/api.hooks.ts` | Add `useCancelResearch()` mutation hook |
| `web/src/pages/QueuePage.tsx` | Render Cancel button in research queue section |

---

## Issue 2 — Training Jobs Not Shown in Queue Page

### Investigation Required

Before writing code, read `src/queues/queue.service.ts` and `src/queues/queue.controller.ts`
to determine whether `GET /v1/cities/:id/queue` returns training jobs in the same response
as build/research, or if training is a separate endpoint.

**Case A — Training jobs are included in `GET /v1/cities/:id/queue`:**
The `useQueue` hook already fetches them. The Queue page simply needs a third card
section (alongside BuildQueueCard and ResearchQueueCard) to render training jobs.
Add `TrainingQueueCard` that lists active and pending training jobs.

**Case B — Training jobs are under a separate endpoint:**
Add a new API client method and hook. Then add `TrainingQueueCard` to the Queue page
using the new query.

### `TrainingQueueCard` Display

```
TrainingQueueCard
  Header: "Training Queue"
  If no active training: "No units in training"
  If active job:
    - Unit type icon + name
    - Amount: "Training 100 Swordsmen"
    - Progress bar (now → completesAt)
    - "Completes at <time>"
    - Cancel button (calls DELETE /v1/cities/:id/train/:queueId if that endpoint exists)
  Pending jobs (if queue supports multiple):
    - List of pending jobs with estimated start times
```

> **Note on cancel:** Confirm whether `DELETE /v1/cities/:id/train/:queueId` exists
> in the backend. If it does, wire it up. If it doesn't, the cancel button is omitted
> (and should be added to the backend in a future phase).

---

## Definition of Done

- [x] `cancelResearch(cityId, queueId)` added to API client
- [x] `useCancelResearch()` mutation hook added
- [x] "Cancel Research" button appears on the active research job in QueuePage
- [x] Clicking "Cancel Research" calls `DELETE /v1/cities/:id/research/:queueId` (Network tab, 200 response)
- [x] After cancel, the research card resets to idle state without page refresh
- [x] Training queue jobs are visible on the Queue page (either as a new card or within the existing queue display)
- [x] Queue page with no active jobs in any queue shows a clear idle state for each section (no blank/broken cards)
- [x] Build cancel and research start are unaffected

---

## Completion Tasks

- [x] Create completion log at `roadmap/completion_logs/phase-10.5.md`
- [x] Begin Phase 10.6 (Map Page Fixes)

---

*10.5 complete → begin 10.6 (Map Page Fixes)*
