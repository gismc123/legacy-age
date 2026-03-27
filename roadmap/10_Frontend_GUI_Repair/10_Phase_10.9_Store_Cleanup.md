# Phase 10.9 — Store Cleanup & Dead Code Removal
### Sub-Phase of: 10 Frontend GUI Repair
### Remove Dead State, Consolidate CityId, and Fix the useCell Hook

**Sub-Phase Status:** Complete
**Depends On:** Phases 10.7 (which may start using `clearNotifications`) and 10.8 (final feature phase)
**Blocks:** 10.10 (final polish — clean codebase required for type-check and lint to pass)

---

## Prerequisite State

- [x] Phases 10.1 through 10.8 complete
- [x] All features wired up — nothing more will be added that could use the dead state
- [x] `npm run type-check` and `npm run lint` baseline recorded (current error/warning count)

---

## Scope

Several pieces of dead or inconsistent state have accumulated in the store layer. This
phase removes them, consolidates the duplicated `cityId` concept, and fixes the orphaned
`useCell` hook. This is a code-quality phase — no new user-facing features.

---

## Issue 1 — `activeCityId` / `setActiveCityId` Are Dead State

### Current State

`game.store.ts` defines:
```typescript
activeCityId: string | null;
setActiveCityId: (id: string) => void;
```

These are never called anywhere in the codebase. The active city ID is exclusively
managed by `auth.store.ts` as `cityId`.

### Fix

Remove `activeCityId` and `setActiveCityId` from `game.store.ts`.

Verify after removal that no import or reference to `activeCityId` exists anywhere in
the `web/src/` tree. If the concept of a "selected/active city" is ever needed in the
future (multi-city expansion), it should be re-introduced deliberately with a clear
data-flow at that time.

---

## Issue 2 — `cityId` Duplication Between Stores

### Current State

- `auth.store.ts` has `cityId: string | null` — used everywhere
- `game.store.ts` had `activeCityId` (dead, removed in Issue 1 above)

After Issue 1 is resolved, `cityId` lives only in `auth.store.ts`. This is correct.

### Verify

Run a grep for all usages of `cityId` across `web/src/` and confirm they all read from
`useAuthStore(s => s.cityId)`. There should be no remaining references to
`useGameStore(s => s.activeCityId)` or `setActiveCityId`.

---

## Issue 3 — `clearNotifications` Was Never Called

### Status After Phase 10.7

Phase 10.7 adds a "Clear All" button in the notification panel that calls
`clearNotifications()`. After Phase 10.7, this action is no longer dead code.

### Action in This Phase

Verify that `clearNotifications` is indeed wired up by Phase 10.7. If Phase 10.7 was
not implemented, add the "Clear All" button here as a minimal fix (one-line call on a
button click). Do not duplicate Phase 10.7 if it is complete.

---

## Issue 4 — `useCell` Hook Is Orphaned

### Current State

`web/src/api/hooks/api.hooks.ts` exports a `useCell(x, y)` hook. However, both
`MapPage.tsx` and `ArmyPage.tsx` use inline `useQuery` calls for cell lookups instead
of calling `useCell`. The hook is exported but never imported.

### Fix Options

**Option A:** Delete `useCell` from the hooks file and keep the inline `useQuery` calls.

**Option B:** Refactor the inline `useQuery` calls in `MapPage` and `ArmyPage` to use
`useCell`. This is the DRY choice.

**Decision:** Use Option B. The `useCell` hook was presumably written as the intended
pattern — the inline calls are the deviation. After Phase 10.6 verifies the map
interactions work, refactoring to `useCell` unifies the pattern.

```typescript
// Replace inline useQuery in MapPage and ArmyPage with:
const { data: cellData } = useCell(selectedX, selectedY);
// where useCell is already defined in api.hooks.ts
```

---

## Issue 5 — `currentTick` Initial Value

### Current State

`game.store.ts` initializes `currentTick: 0`. Phase 10.7 displays `Tick #0` until the
first WebSocket message arrives, then changes to show the actual tick.

### Fix

Change the initial value to `null` (or `-1` if the type is `number`):

```typescript
currentTick: number | null  // null means "not yet received"
```

The TopBar display logic from Phase 10.7 should already handle `null` by showing `Tick #–`.
Confirm this is consistent with the Phase 10.7 implementation.

---

## TypeScript and Lint Verification

After all cleanup in this phase:

```bash
cd web
npm run type-check   # npx tsc --noEmit — must exit 0 with 0 errors
npm run lint         # must exit 0 with 0 warnings
```

Any remaining type errors are blockers — fix them before marking this phase complete.

---

## Files to Change

| File | Change |
|---|---|
| `web/src/store/game.store.ts` | Remove `activeCityId`, `setActiveCityId`; change `currentTick` initial to `null` and type to `number \| null` |
| `web/src/api/hooks/api.hooks.ts` | Remove `useCell` orphan OR ensure both MapPage and ArmyPage import it |
| `web/src/pages/MapPage.tsx` | Replace inline `useQuery` for cell with `useCell` (if Option B) |
| `web/src/pages/ArmyPage.tsx` | Replace inline `useQuery` for cell with `useCell` (if Option B) |

---

## Definition of Done

- [x] `activeCityId` and `setActiveCityId` removed from `game.store.ts`
- [x] No references to `activeCityId` remain anywhere in `web/src/`
- [x] `useCell` is either deleted (Option A) or used by both MapPage and ArmyPage (Option B)
- [x] `currentTick` initial value is `null`; TopBar correctly shows `Tick #–` until first WS message
- [x] `clearNotifications` is called from the UI (either from Phase 10.7 or added here)
- [x] `npm run type-check` exits 0 with 0 errors
- [x] `npm run lint` exits 0 with 0 warnings

---

## Completion Tasks

- [x] Create completion log at `roadmap/completion_logs/phase-10.9.md`
- [x] Begin Phase 10.10 (End-to-End Integration Smoke Tests & Polish)

---

*10.9 complete → begin 10.10 (End-to-End Smoke Tests & Final Polish)*
