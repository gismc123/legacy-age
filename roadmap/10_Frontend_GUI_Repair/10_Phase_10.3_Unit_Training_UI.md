# Phase 10.3 — Unit Training UI
### Sub-Phase of: 10 Frontend GUI Repair
### Build the Missing Frontend for POST /v1/cities/:id/train

**Sub-Phase Status:** Complete
**Depends On:** Phase 10.1 (URL fixes), Phase 10.2 (cityId always available before protected pages mount)
**Blocks:** Nothing — standalone feature

---

## Prerequisite State

- [x] Phase 10.1 and 10.2 complete
- [x] `POST /v1/cities/:id/train` is confirmed working in the backend (accepts `{ unitType, amount }`)
- [x] The backend's `UNIT_STATS` or equivalent unit type enum is known (confirm the valid
  `unitType` values accepted by the DTO)

---

## Scope

The `ArmyPage` currently shows garrison counts and a "Send March" form. There is no way
to increase garrison counts. The backend `POST /v1/cities/:id/train` endpoint accepts a
unit type and amount, enqueues training in the same queue system used by builds, and
consumes resources. The frontend has none of this wired up.

This phase adds a `TrainUnitsForm` component to the Army page alongside the existing
`GarrisonTable`, and adds the `trainUnits` method to the API client.

---

## Backend Contract

```
POST /v1/cities/:id/train
Authorization: Bearer <token>
Content-Type: application/json

Body:
{
  "unitType": "swordsman" | "archer" | "cavalry" | "siege",  // confirm exact enum values
  "amount": number   // positive integer
}

Success: 201 Created
  {
    "queueId": "uuid",
    "unitType": "swordsman",
    "amount": 100,
    "completesAt": "ISO-8601 timestamp"
  }

Errors:
  400 — invalid unitType or amount ≤ 0
  402 — insufficient resources
  409 — training queue already full (if capacity limit applies)
```

> **Action before coding:** Confirm exact `unitType` string values by reading
> `src/queues/dto/enqueue-train.dto.ts` or the OpenAPI spec. Update this document
> with the confirmed values.

---

## UI Design

### Location

Add a new collapsible card "Train Units" below the `GarrisonTable` on `ArmyPage`.

```
ArmyPage
├── GarrisonTable (existing)
├── TrainUnitsCard (NEW)
│   ├── Unit selector — one row per unit type
│   │   Each row: unit icon/name | ATK/DEF/HP stats | amount input | Train button
│   └── Feedback: success toast (shows completion time) | error message
└── SendMarchForm (existing)
```

### `TrainUnitsCard` Component Behavior

```
1. Render a row for each unit type (swordsman, archer, cavalry, siege)
2. Each row shows:
   - Unit name and icon (reuse UNIT_STATS data already in ArmyPage)
   - ATK / DEF / HP / SPD summary (already in UNIT_STATS constant)
   - A number input (min 1, step 1, no max at UI level — server validates)
   - A "Train" button
3. On "Train" click:
   a. Disable the button and show spinner
   b. Call apiClient.trainUnits(cityId, { unitType, amount })
   c. On success:
      - Show toast: "Training <amount> <unitType> — ready at <completesAt>"
      - Invalidate the `queue` query (so QueuePage reflects the new training job)
      - Reset the amount input to empty
   d. On error (402 insufficient resources):
      - Show inline error under the row: "Not enough resources"
   e. On error (409 queue full):
      - Show inline error: "Training queue is full"
   f. On any other error:
      - Show inline error with status message
```

---

## Files to Create / Modify

| File | Action | Purpose |
|---|---|---|
| `web/src/api/client.ts` | Modify | Add `trainUnits(cityId, dto)` calling `POST /v1/cities/:id/train` |
| `web/src/api/hooks/api.hooks.ts` | Modify | Add `useTrainUnits()` mutation hook (mirrors `useStartBuild` structure) |
| `web/src/components/game/TrainUnitsCard.tsx` | Create | The training UI card component |
| `web/src/pages/ArmyPage.tsx` | Modify | Import and render `<TrainUnitsCard />` below `<GarrisonTable />` |

---

## `trainUnits` API Client Method

```typescript
trainUnits(cityId: string, dto: { unitType: string; amount: number }) {
  return this.post<TrainUnitsResponse>(`/cities/${cityId}/train`, dto);
}
```

Where `TrainUnitsResponse` is:
```typescript
interface TrainUnitsResponse {
  queueId: string;
  unitType: string;
  amount: number;
  completesAt: string; // ISO-8601
}
```

---

## `useTrainUnits` Mutation Hook

```typescript
export function useTrainUnits() {
  const queryClient = useQueryClient();
  const cityId = useAuthStore(s => s.cityId);

  return useMutation({
    mutationFn: (dto: { unitType: string; amount: number }) =>
      apiClient.trainUnits(cityId!, dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['queue', cityId] });
    },
  });
}
```

---

## Definition of Done

- [x] `apiClient.trainUnits()` method added to `web/src/api/client.ts`
- [x] `useTrainUnits()` mutation hook added to `web/src/api/hooks/api.hooks.ts`
- [x] `TrainUnitsCard` component created with one row per unit type
- [x] Submitting a valid training request calls `POST /v1/cities/:id/train` (visible in Network tab, returns 201)
- [x] Success toast shows unit type, amount, and completion time
- [x] After successful training, the Queue page reflects the new training job
- [x] Insufficient-resource error shows inline under the appropriate unit row
- [x] Queue-full error shows inline message
- [x] The "Send March" form and `GarrisonTable` are unaffected by this change

---

## Completion Tasks

- [x] Create completion log at `roadmap/completion_logs/phase-10.3.md`
- [x] Begin Phase 10.4 (Hospital UI)

---

*10.3 complete → begin 10.4 (Hospital UI)*
