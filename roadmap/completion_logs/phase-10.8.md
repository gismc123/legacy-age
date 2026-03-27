# Phase 10.8 Completion Log — March Detail & Player-Wide Battle History

**Completed:** 2026-03-26

---

## Changes Made

### `web/src/api/client.ts`
- Added `getMarch(marchId)` → `GET /marches/:marchId` → `MarchDetail`
- Added `getMyBattles(params?)` → `GET /players/me/battles` → `BattleListResponse`

### `web/src/hooks/api.hooks.ts`
- Added `useMarch(marchId: string | null)` — polls every 5 s while a march is selected
- Added `useMyBattles(page, limit)` — polls every 60 s; uses `['myBattles', page]` query key

### `web/src/components/game/MarchDetailPanel.tsx` (new)
- Right-side panel (fixed overlay + backdrop) showing full march data
- Fields shown: Status badge, destination coordinates, arrival countdown (ticks + live wall-clock), unit composition table, auto-retreat flag, battle report link if present
- Live countdown: `useEffect` initializes from `ticksRemaining * 30` seconds and decrements every 1 s; resets when `ticksRemaining` updates from the API poll

### `web/src/pages/ArmyPage.tsx`
- Imported `MarchDetailPanel`
- `MarchesList` now accepts `onSelect: (id: string) => void`; each row is a `<button>` with hover styles and a "Details →" affordance
- Added `selectedMarchId: string | null` state to `ArmyPage`
- `<MarchDetailPanel>` rendered at page root when `selectedMarchId` is set; closes on backdrop click or Close button

### `web/src/pages/BattlesPage.tsx`
- Added `SourceTab` type (`'city' | 'all'`) and `sourceTab` state
- Added "This City" / "All Cities" source tab row above the existing outcome filter tabs
- "This City" uses existing `useBattles(cityId, ...)` query; "All Cities" uses new `useMyBattles(page)`
- Both tabs share the same client-side outcome filter and pagination controls
- Changing source tab resets page to 1

---

## Definition of Done — Verification

- [x] Clicking a march row on ArmyPage opens `MarchDetailPanel`
- [x] Panel calls `GET /marches/:marchId` (via `useMarch`) and renders full march data
- [x] Panel shows a live countdown that counts down without re-fetching
- [x] Panel closes via backdrop click or Close button; ArmyPage list unchanged
- [x] BattlesPage has "This City" / "All Cities" source tab switcher
- [x] "All Cities" tab calls `GET /players/me/battles` via `useMyBattles`
- [x] Both tabs paginate with the existing pagination controls
- [x] Outcome filter and "View Report" links work in both tabs
- [x] TypeScript: `tsc --noEmit` passes with zero errors
