# Phase 10.10 — End-to-End Smoke Tests & Final Polish
### Sub-Phase of: 10 Frontend GUI Repair
### Full UI Walkthrough Verification, Error Boundary Coverage, and Loading State Audit

**Sub-Phase Status:** Pending
**Depends On:** Phases 10.1–10.9 (all features implemented and dead code removed)
**Blocks:** Nothing — final phase of series

---

## Prerequisite State

- [ ] All prior phases (10.1–10.9) are complete
- [ ] `npm run type-check` exits 0
- [ ] `npm run lint` exits 0
- [ ] A running dev environment with backend API, Redis, and PostgreSQL available

---

## Scope

This is a verification and polish phase, not a new-features phase. It:

1. Runs a structured manual smoke test of every page and feature added in Phase 10
2. Audits all pages for consistent loading state (spinner) and error state (message + retry)
3. Adds a top-level React Error Boundary to catch unhandled component crashes
4. Verifies the full new-player journey end-to-end
5. Performs a production build and verifies it compiles cleanly

---

## Smoke Test Checklist

Each item must be tested manually in a browser with DevTools Network tab open.

### Auth Flow

- [ ] **Register** — new account creates a player and redirects to `/onboarding`
- [ ] **Onboarding** — city name, coordinates, and resources are displayed correctly
- [ ] **Login** — valid credentials redirect to `/dashboard`; `cityId` is populated before first API calls fire
- [ ] **Logout** — `POST /v1/auth/logout` appears in Network tab; redirect to `/login`; old refresh token rejected on re-use attempt
- [ ] **Token refresh** — let the access token expire (or shorten its TTL in dev); confirm auto-refresh fires transparently without logging the user out
- [ ] **Auth guard** — directly navigate to `/dashboard` without a token; confirm redirect to `/login`

### Dashboard

- [ ] Welcome banner shows correct username
- [ ] Tick counter shows current tick number and updates when WS delivers events
- [ ] Army summary card shows total unit count
- [ ] Marches summary card shows active march count
- [ ] Research summary card shows active research name or "None active"
- [ ] Battles summary card shows recent battle count

### Map Page

- [ ] Canvas renders terrain tiles (not a solid dark background)
- [ ] Default viewport centers on the player's city
- [ ] Panning moves the canvas without errors
- [ ] Clicking a tile loads the cell inspector panel with all fields populated
- [ ] Inspector closes cleanly
- [ ] "Find Cell" search panel returns results for each terrain type
- [ ] "Jump to" from search results re-centers the viewport
- [ ] Loading spinner appears while map data is fetching
- [ ] Error state shows when API is unreachable (disconnect backend temporarily)

### Queue Page

- [ ] Build queue shows active build with progress bar
- [ ] "Cancel Build" calls DELETE and removes the job
- [ ] "Start Build" enqueues a new build
- [ ] Research queue shows active research with progress bar
- [ ] "Cancel Research" calls DELETE and removes the research job
- [ ] "Start Research" enqueues a new research job
- [ ] Training queue shows active training jobs (from Phase 10.3)

### Army Page

- [ ] Garrison table shows current unit counts
- [ ] Hospital card shows correct wounded count and state
- [ ] Heal order enqueues, progress bar advances, completes
- [ ] Hospital cancel returns units to wounded pool
- [ ] Train Units card submits successfully, toast shows completion time
- [ ] After training, Queue page reflects the new job
- [ ] "Look Up Cell" in Send March form returns cell data
- [ ] Clicking a march row opens MarchDetailPanel with live countdown
- [ ] Send March form submits successfully; new march appears in the list

### Battles Page

- [ ] "This City" tab shows city-scoped battles
- [ ] "All Cities" tab shows player-wide battles
- [ ] Pagination works on both tabs
- [ ] Clicking a battle row navigates to BattleReportPage
- [ ] BattleReportPage displays full battle data

### Settings Page

- [ ] Current email and username display correctly (not `…` placeholders)
- [ ] Account creation date displays correctly
- [ ] Save email — PATCH fires, success toast shown
- [ ] Change password — PATCH fires, success toast shown
- [ ] Invalid email format shows validation error

### WebSocket / Notifications

- [ ] Notifications panel shows new notifications when WS delivers them
- [ ] "Clear All" resets badge to 0
- [ ] Opening the notification panel marks visible items as seen
- [ ] ReconnectBanner appears when WS is disconnected; disappears on reconnect

---

## Loading State Audit

For each page and major component, verify:

| Page / Component | Loading spinner shown? | Error state shown? | Empty state shown? |
|---|---|---|---|
| DashboardPage | Each card individually | Each card individually | "No data yet" where applicable |
| MapPage | Yes (canvas overlay) | Yes (error overlay + retry) | "No terrain in area" |
| QueuePage | Per queue card | Per queue card | "Queue empty" per section |
| ArmyPage — GarrisonTable | Yes | Yes | "No units in garrison" |
| ArmyPage — HospitalCard | Yes | Yes | "No wounded units" |
| ArmyPage — TrainUnitsCard | Per row button spinner | Inline per row | N/A |
| ArmyPage — SendMarchForm | Button spinner on submit | Inline form error | N/A |
| ArmyPage — MarchDetailPanel | Yes | Yes | N/A |
| BattlesPage | Yes | Yes | "No battles recorded" |
| BattleReportPage | Yes | Yes | N/A |
| SettingsPage | Per section | Per section | N/A |

Any missing loading or error states found during the audit should be added as part of
this phase before marking it complete.

---

## Error Boundary

Add a top-level `ErrorBoundary` component in `App.tsx` wrapping the entire router.

```tsx
// web/src/components/ErrorBoundary.tsx
// Class component implementing componentDidCatch:
//   Render fallback: "Something went wrong. Refresh the page or contact support."
//   Log error to console (dev) or to a future error reporting service (prod)
```

Wrap in `App.tsx`:
```tsx
<ErrorBoundary>
  <BrowserRouter>
    {/* existing router tree */}
  </BrowserRouter>
</ErrorBoundary>
```

This prevents a crashed component from rendering a blank white screen with no context.

---

## Production Build Verification

```bash
cd web
npm run build

# Expected:
# ✓ built in Xs
# dist/index.html
# dist/assets/index-[hash].js  — size should be reasonable (< 2MB uncompressed)
# Exit code: 0

npm run type-check
# Exit code: 0, 0 errors

npm run lint
# Exit code: 0, 0 warnings
```

If the build fails or produces type errors, resolve them before marking this phase done.

---

## Definition of Done

- [ ] All smoke test checklist items pass
- [ ] All loading and error states are present per the audit table
- [ ] `ErrorBoundary` component added and wraps the router
- [ ] `npm run build` exits 0 and produces a valid `dist/` directory
- [ ] `npm run type-check` exits 0
- [ ] `npm run lint` exits 0
- [ ] No regressions from Phase 10.1 through 10.9

---

## Completion Tasks

- [ ] Create completion log at `roadmap/completion_logs/phase-10.10.md`
- [ ] Update `MASTER_CONTEXT.md` — add a note under Frontend section summarizing the
  Phase 10 repair work: URL fixes, missing features added, dead code removed
- [ ] **Phase 10 is complete — the frontend GUI is fully wired to the backend API**

---

*Phase 10 complete. All frontend GUI gaps are resolved. The UI now covers every player-facing backend endpoint.*
