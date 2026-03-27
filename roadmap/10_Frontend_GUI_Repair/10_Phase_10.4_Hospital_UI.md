# Phase 10.4 — Hospital UI
### Sub-Phase of: 10 Frontend GUI Repair
### Build the Missing Frontend for the Wounded Unit / Healing Queue Mechanic

**Sub-Phase Status:** Complete
**Depends On:** Phase 10.3 (Unit Training UI — establishes the queue-card pattern to reuse)
**Blocks:** Nothing — standalone feature

---

## Prerequisite State

- [x] Phase 10.3 complete (the queue-card + mutation pattern is established)
- [x] Backend hospital endpoints confirmed working:
  - `GET /v1/cities/:id/hospital` returns the wounded pool and active heal order
  - `POST /v1/cities/:id/hospital` accepts `{ amount }` and enqueues healing
  - `DELETE /v1/cities/:id/hospital/:queueId` cancels an active heal order
- [x] Backend `hospital_queue` schema understood (confirm fields returned by GET)

---

## Scope

The hospital mechanic is fully implemented in the backend (Phase 4.4 migration, full
queue service support) but has zero frontend presence. After a losing battle, wounded
units go into a city's "wounded pool" and stay there indefinitely unless the player
spends food (or other resources) to heal them. Without this UI, players have no way to:

- See how many wounded units they have
- Heal wounded units back into their garrison
- Cancel an active heal order

This is a significant gameplay gap — players see units "disappear" after battles with no
explanation and no recovery path through the UI.

---

## Backend Contract

```
GET /v1/cities/:id/hospital
Response 200:
  {
    "wounded": { "swordsman": 0, "archer": 42, "cavalry": 0, "siege": 0 },
    "activeHealOrder": null | {
      "queueId": "uuid",
      "amount": 42,
      "completesAt": "ISO-8601"
    }
  }

POST /v1/cities/:id/hospital
Body: { "amount": number }   // number of wounded to heal (must be ≤ total wounded)
Response 201:
  {
    "queueId": "uuid",
    "amount": 42,
    "completesAt": "ISO-8601"
  }

DELETE /v1/cities/:id/hospital/:queueId
Response 200: { "refunded": number }  // wounded units returned to pool
```

> **Action before coding:** Confirm response shape by reading
> `src/queues/hospital.service.ts` and `src/queues/queue.controller.ts`.
> Update this doc if fields differ.

---

## UI Design

### Location

Add a `HospitalCard` to the `ArmyPage`, between the `GarrisonTable` and the
`TrainUnitsCard` added in Phase 10.3.

```
ArmyPage
├── GarrisonTable (existing)
├── HospitalCard (NEW — Phase 10.4)
├── TrainUnitsCard (Phase 10.3)
└── SendMarchForm (existing)
```

### `HospitalCard` Component Behavior

```
State A — No wounded units:
  Show greyed-out card: "No wounded units"

State B — Wounded units present, no active heal order:
  Show breakdown: "<N> archer wounded" (list all non-zero unit types)
  Show total: "<Total> total wounded"
  Show input: "Heal [____] units" + "Heal" button
  On "Heal" click: POST /v1/cities/:id/hospital { amount }
    - On 201: show progress bar + "Healing <N> units — done at <time>"; invalidate hospital query
    - On 400 (amount > wounded): show "Cannot heal more than <wounded> units"
    - On 402 (insufficient food): show "Not enough food to begin healing"

State C — Active heal order in progress:
  Show progress bar (current time vs completesAt)
  Show: "Healing <amount> units — done at <completesAt>"
  Show "Cancel" button
  On Cancel: DELETE /v1/cities/:id/hospital/:queueId
    - On 200: show "Healing cancelled. <refunded> units returned to wounded pool."
    - Invalidate hospital query
```

### Auto-Refresh

The `useHospital` query should poll every 10 seconds (same interval as `useResources`)
so the progress bar and state transitions update without manual refresh.

---

## Files to Create / Modify

| File | Action | Purpose |
|---|---|---|
| `web/src/api/client.ts` | Modify | Add `getHospital`, `healUnits`, `cancelHeal` methods |
| `web/src/api/hooks/api.hooks.ts` | Modify | Add `useHospital()`, `useHealUnits()`, `useCancelHeal()` |
| `web/src/components/game/HospitalCard.tsx` | Create | Hospital UI card |
| `web/src/pages/ArmyPage.tsx` | Modify | Import and render `<HospitalCard />` |

---

## API Client Methods

```typescript
getHospital(cityId: string) {
  return this.get<HospitalResponse>(`/cities/${cityId}/hospital`);
}

healUnits(cityId: string, dto: { amount: number }) {
  return this.post<HealOrderResponse>(`/cities/${cityId}/hospital`, dto);
}

cancelHeal(cityId: string, queueId: string) {
  return this.delete<{ refunded: number }>(`/cities/${cityId}/hospital/${queueId}`);
}
```

---

## `useHospital` Query Hook

```typescript
export function useHospital() {
  const cityId = useAuthStore(s => s.cityId);
  return useQuery({
    queryKey: ['hospital', cityId],
    queryFn: () => apiClient.getHospital(cityId!),
    enabled: !!cityId,
    refetchInterval: 10_000,
  });
}
```

Mutation hooks `useHealUnits` and `useCancelHeal` follow the same pattern as
`useStartBuild` and `useCancelBuild` in the existing hooks file — on success,
invalidate `['hospital', cityId]`.

---

## Definition of Done

- [x] `apiClient.getHospital()`, `healUnits()`, and `cancelHeal()` added to client
- [x] `useHospital()`, `useHealUnits()`, `useCancelHeal()` added to hooks
- [x] `HospitalCard` renders correctly for all three states (no wounded / wounded+idle / active heal)
- [x] `POST /v1/cities/:id/hospital` is called when player clicks "Heal" (Network tab, 201 response)
- [x] Progress bar advances over time without page refresh
- [x] Cancel button calls `DELETE` and card reverts to State B
- [x] Error states (amount too high, insufficient food) show inline messages
- [x] `GarrisonTable`, `TrainUnitsCard`, and `SendMarchForm` are unaffected

---

## Completion Tasks

- [x] Create completion log at `roadmap/completion_logs/phase-10.4.md`
- [x] Begin Phase 10.5 (Queue Page Completeness)

---

*10.4 complete → begin 10.5 (Queue Page Completeness)*
