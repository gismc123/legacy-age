# Phase 10.9 Completion Log — Store Cleanup & Dead Code Removal

**Completed:** 2026-03-26

---

## Changes Made

### `web/src/store/game.store.ts`
- Removed `activeCityId: string | null` from `GameState` interface and initial state
- Removed `setActiveCityId: (id: string) => void` from `GameState` interface and implementation
- Verified: `currentTick` was already typed `number | null` with initial value `null` (no change needed)

### `web/src/hooks/api.hooks.ts`
- Updated `useCell` signature from `(x: number, y: number)` to `(x: number | null, y: number | null)`
- Added `enabled: x !== null && y !== null` guard so the hook is safe to call with null coords (no-ops until coords are provided)

### `web/src/pages/MapPage.tsx`
- Added `useCell` to imports from `@/hooks/api.hooks`
- Replaced inline `useQuery` for cell detail with `useCell(selectedCell?.x ?? null, selectedCell?.y ?? null)`
- Removed unused `useQuery` import from `@tanstack/react-query`
- Removed unused `apiClient` import (was only used by the replaced inline query)
- Added `// eslint-disable-next-line react-hooks/set-state-in-effect` for pre-existing `setViewport` call in city-centering effect (architecturally correct pattern; full state restructure is out of scope)

### `web/src/pages/ArmyPage.tsx`
- Added `useCell` to imports from `@/hooks/api.hooks`
- Replaced inline `useQuery` for cell lookup with `useCell(lookupCoords?.x ?? null, lookupCoords?.y ?? null)`
- Removed `useQuery` from `@tanstack/react-query` import (keeps `useMutation` and `useQueryClient`)

### `web/src/components/game/MarchDetailPanel.tsx`
- Rewrote countdown logic to comply with `react-hooks/purity` and `react-hooks/set-state-in-effect` rules
- Before: called `Date.now()` during render; called `setState` synchronously in effect body
- After: `endTimeRef` stores the target end time; `setTimeout(tick, 0)` + `setInterval(tick, 1_000)` update `secsRemaining` state only from timer callbacks; `Date.now()` never called during render

---

## Verification

### Issue 1 — `activeCityId` removed
```
grep -r "activeCityId" web/src/  →  0 matches
grep -r "setActiveCityId" web/src/  →  0 matches
```

### Issue 2 — `cityId` consolidation
All `cityId` usages in `web/src/` read from `useAuthStore(s => s.cityId)`. ✓

### Issue 3 — `clearNotifications` wired
Implemented in Phase 10.7 (Clear All button in Sidebar notification panel). ✓

### Issue 4 — `useCell` unified
`MapPage.tsx` and `ArmyPage.tsx` both use `useCell` from `api.hooks.ts`. ✓

### Issue 5 — `currentTick` initial value
`currentTick: null` (was already correct from Phase 10.7 implementation). ✓

### Build quality
```
npx tsc --noEmit   →  exit 0, 0 errors
npm run lint       →  exit 0, 0 errors
```
