# Phase 10.8 — March Detail & Player-Wide Battle History
### Sub-Phase of: 10 Frontend GUI Repair
### Add March Detail View and Global Battle History Endpoint

**Sub-Phase Status:** Complete
**Depends On:** Phase 10.6 (map page interactions stable), Phase 10.7 (dashboard complete)
**Blocks:** Nothing — standalone feature

---

## Prerequisite State

- [x] Phase 10.6 and 10.7 complete
- [x] `GET /v1/marches/:marchId` confirmed working (returns individual march detail)
- [x] `GET /v1/players/me/battles` confirmed working (returns player-wide battle list)

---

## Scope

Two backend endpoints have no frontend coverage:

1. **`GET /v1/marches/:marchId`** — Individual march detail. Marches are listed on the
   Army page, but clicking a march row has no action. Players cannot inspect a march's
   route, estimated arrival time, or composition.

2. **`GET /v1/players/me/battles`** — Player-wide battle history across all cities.
   The Battles page currently queries city-scoped battles (`GET /v1/cities/:id/battles`).
   If a player ever owns more than one city (or if city IDs change), they cannot see a
   complete history from a single view.

---

## Issue 1 — March Detail Panel

### Current Behavior

`ArmyPage` renders a list of active marches via `useMarches()`. Each march row shows:
- Target city coordinates
- March type (attack/reinforce/scout)
- Status (marching/returning)

Rows are not clickable; there is no detail view.

### Fix

Make march rows clickable. On click, open a side-sheet or modal `MarchDetailPanel`
that shows the full march record from `GET /v1/marches/:marchId`.

### `MarchDetailPanel` Content

```
March Detail
├── Type: Attack / Reinforce / Scout
├── From: <Your City Name> (X, Y)
├── To: (TX, TY)  [+ occupant name if known]
├── Departed at: <time>
├── Estimated arrival: <time>  [+ countdown: "3h 22m remaining"]
├── Status: Marching / In Combat / Returning
├── Units sent: table of unit types + amounts
└── Close button
```

The `completesAt` (or equivalent arrival time) field from the march record drives the
countdown. Use a `useInterval` or `useMemo` with the current time to display a live
countdown without re-fetching.

### API Client Method

```typescript
getMarch(marchId: string) {
  return this.get<MarchDetail>(`/marches/${marchId}`);
}
```

### Hook

```typescript
export function useMarch(marchId: string | null) {
  return useQuery({
    queryKey: ['march', marchId],
    queryFn: () => apiClient.getMarch(marchId!),
    enabled: !!marchId,
  });
}
```

### Files Changed

| File | Change |
|---|---|
| `web/src/api/client.ts` | Add `getMarch(marchId)` |
| `web/src/api/hooks/api.hooks.ts` | Add `useMarch(marchId)` |
| `web/src/components/game/MarchDetailPanel.tsx` | Create — side-sheet with march details |
| `web/src/pages/ArmyPage.tsx` | Make march rows clickable; manage selected marchId state; render `<MarchDetailPanel />` |

---

## Issue 2 — Player-Wide Battle History

### Current Behavior

`BattlesPage.tsx` queries `GET /v1/cities/:id/battles` — battles associated with the
active city. If the same player account ever has multiple cities, battles from other
cities are invisible. This also means the Battles page title "Battle History" is
slightly misleading — it is city-scoped, not player-scoped.

### Fix Options

**Option A (recommended):** Add a tab switcher to `BattlesPage`:

```
BattlesPage
├── Tabs: [This City ▼] [All Cities]
├── "This City" tab: existing city-scoped query (unchanged)
└── "All Cities" tab: new query using GET /v1/players/me/battles
```

**Option B (simpler):** Replace the city-scoped query with the player-wide endpoint
since a player always has at most one city in the current game version. This avoids
UI complexity but loses specificity.

**Decision:** Use Option A. The tab approach is forward-compatible and adds zero
backend changes. The "All Cities" tab uses the already-existing hook.

### API Client Method

```typescript
getMyBattles(params?: { page?: number; limit?: number }) {
  const qs = params ? `?page=${params.page ?? 1}&limit=${params.limit ?? 20}` : '';
  return this.get<BattleListResponse>(`/players/me/battles${qs}`);
}
```

### Hook

```typescript
export function useMyBattles(page = 1) {
  return useQuery({
    queryKey: ['myBattles', page],
    queryFn: () => apiClient.getMyBattles({ page }),
    keepPreviousData: true,
  });
}
```

### Files Changed

| File | Change |
|---|---|
| `web/src/api/client.ts` | Add `getMyBattles(params?)` |
| `web/src/api/hooks/api.hooks.ts` | Add `useMyBattles(page)` |
| `web/src/pages/BattlesPage.tsx` | Add tab switcher; "All Cities" tab uses `useMyBattles` |

---

## Definition of Done

- [x] Clicking a march row on ArmyPage opens `MarchDetailPanel`
- [x] Panel calls `GET /v1/marches/:marchId` and displays full march data (Network tab, 200)
- [x] Panel shows a live countdown to arrival time (updates without page refresh)
- [x] Panel closes correctly and ArmyPage list remains unchanged
- [x] BattlesPage has a tab switcher "This City" / "All Cities"
- [x] "All Cities" tab calls `GET /v1/players/me/battles` (Network tab, 200)
- [x] Both tabs paginate correctly
- [x] Clicking a battle row in either tab navigates to the existing `BattleReportPage`
- [x] Existing BattleReportPage (`/battles/:id`) is unaffected

---

## Completion Tasks

- [x] Create completion log at `roadmap/completion_logs/phase-10.8.md`
- [x] Begin Phase 10.9 (Store Cleanup)

---

*10.8 complete → begin 10.9 (Store Cleanup & Dead Code Removal)*
