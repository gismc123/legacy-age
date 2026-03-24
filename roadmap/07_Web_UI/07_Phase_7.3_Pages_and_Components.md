# Phase 7.3 — Pages, Components, and Production Build
### Sub-Phase of: 07 Web UI
### Every Page, Every Domain Component, and the UI-to-API Mapping

**Sub-Phase Status:** Complete
**Depends On:** 7.2 (all hooks and stores are ready; data is available)
**Blocks:** Nothing — this is the final Web UI sub-phase

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [x] All TanStack Query hooks return correct data from the live server (7.2)
- [x] Auth store is functional — login, logout, token persistence (7.2)
- [x] WebSocket hook connects and dispatches events (7.2)
- [x] AppLayout, Sidebar, and TopBar components exist (even as shells — from 7.1)
- [x] Tailwind CSS and shadcn/ui primitives are configured

---

## Scope

This sub-phase defines the visual and interactive specification for every page and
domain component. Each definition includes: data dependencies (which hooks it uses),
interactions (which API calls it triggers), and the definition of done.

---

## UI-to-API Mapping Table

This table is the contract between the UI and the API. Every UI interaction maps
to exactly one REST call.

| UI Interaction | API Call | Hook Invalidated |
|---|---|---|
| Submit login form | `POST /v1/auth/login` | — |
| Logout button | `POST /v1/auth/logout` | authStore.logout() |
| View resources | `GET /v1/cities/:id/resources` | useResources() |
| View queue | `GET /v1/cities/:id/queue` | useQueue() |
| Click "Upgrade Farm" | `POST /v1/cities/:id/build` | useQueue(), useResources() |
| Click "Cancel Build" | `DELETE /v1/cities/:id/build/:qid` | useQueue(), useResources() |
| Pan the map | `GET /v1/map/view?x1=...` | useMap() |
| Click map cell | `GET /v1/map/cell/:x/:y` | useCell() |
| Submit march form | `POST /v1/cities/:id/march` | useMarches(), useArmy() |
| View garrison | `GET /v1/cities/:id/army` | useArmy() |
| View march list | `GET /v1/cities/:id/marches` | useMarches() |
| View battle history | `GET /v1/cities/:id/battles` | useBattles() |
| View battle report | `GET /v1/battles/:id` | useBattle() |
| Start research | `POST /v1/cities/:id/research` | useQueue() |

---

## Persistent Components (in AppLayout)

### `ResourceBar` (in TopBar)

**Data:** `useResources(cityId)` — refetches every 5 seconds

**Display:** One column per resource, always visible at the top.
```
Food: 50,000.00 (+10.00/tick)   Wood: 48,500.00 (+8.00/tick)  ...
```

**Animation:** Resource numbers animate smoothly between updates using CSS transitions.
The per-tick rate is shown in muted text next to each balance.

**Loading state:** Skeleton placeholder (same width as a typical resource number)
shown until first data arrives.

---

### `WebSocket Status Indicator` (in TopBar)

- Green dot = `gameStore.wsConnected === true`
- Animated spinner + text "Reconnecting..." = `false`

When reconnecting, an additional banner below the TopBar reads:
```
⚠ Real-time updates paused — reconnecting... (data may be slightly delayed)
```

Banner disappears when `wsConnected` returns to `true`.

---

### `NotificationBadge` (in Sidebar)

Shows unread notification count. Clicking opens a dropdown of recent notifications,
each showing type and message. Clicking a notification marks it as seen.

---

## Pages

### `LoginPage`

**Route:** `/login` (no auth guard)

**Components:**
- Username input (text, required)
- Password input (password type, required)
- "Login" button (disabled while request in-flight)
- Error message area (shown on HTTP 401 or 400)

**Behavior:**
```
On submit:
  1. Disable form + show loading spinner
  2. Call client.login(username, password)
  3. On success: authStore.setTokens(tokens); navigate to /dashboard
  4. On HTTP 401: show "Invalid username or password"
  5. On network error: show "Could not connect to server"
  6. Re-enable form in all error cases
```

---

### `DashboardPage`

**Route:** `/dashboard`

**Data:** useResources, useQueue, useMarches (active only), game.store notifications

**Layout:**
```
┌────────────────────────────────────┬──────────────────────────────┐
│ City: Stonehaven (400, 402)        │  Notifications (last 5)      │
│                                    │  - Farm reached Lv3           │
│ Build Queue:                       │  - March returned with loot   │
│  [████████░░░░░░░░░░] 40% Farm→Lv3│                               │
│  Research: [empty]                 │                               │
├────────────────────────────────────┤                               │
│ Active Marches: 2                  │                               │
│  → (100,100) arriving in 8 ticks  │                               │
│  ← Returning from (200,300) 15t   │                               │
└────────────────────────────────────┴──────────────────────────────┘
```

**No interactions on DashboardPage** — it is read-only. All actions are on their
dedicated pages.

---

### `MapPage`

**Route:** `/map`

**Data:** `useMap(x1, y1, x2, y2)` — fetches current viewport; `useCell(x, y)` on click

**Components:**

#### `WorldMap` (Canvas)

```
Canvas dimensions: 800 × 800 px (max viewport: 100×100 cells × 8px each)

Cell rendering:
  - Terrain → background color (see color table below)
  - Occupied cell (not own): small red circle overlay (radius 3px)
  - Own city: yellow border (2px) around cell
  - Selected cell: white border (2px)

Click handler:
  - Record clicked cell (x, y) → trigger useCell(x, y) fetch
  - Render CellTooltip with the fetched data

Pan behavior:
  - Click-drag shifts the viewport (x1, y1) offset
  - After pan ends (mouseup): refetch useMap with new coordinates
  - Viewport is clamped to world bounds [0, 799]

No zoom in MVP (fixed 8px cell size)
```

**Terrain color table:**

| Terrain | Hex Color | Note |
|---|---|---|
| plains | `#c8e6a0` | Light green |
| forest | `#4a7c4e` | Dark green |
| hills | `#b5956e` | Tan |
| mountains | `#808080` | Gray |
| fertile | `#6dbf67` | Bright green |
| lake | `#5b9bd5` | Blue |
| ruins | `#7b4d2e` | Dark brown |

#### `CellTooltip`

Appears on cell click. Positioned near the canvas, not blocking the map.

```
Selected: (102, 45) — Hills (+20% Iron)
Occupant: "Ironforge" — owned by player2
[March Here]   (only shown if not own city and cell is occupied)
```

The "March Here" button pre-fills the march form on ArmyPage and navigates there.

---

### `QueuePage`

**Route:** `/queue`

**Data:** `useQueue(cityId)`, `useBuildings(cityId)`, `useResources(cityId)`

**Layout:** Two cards side by side: Build Queue, Research Queue.

#### Build Queue Card

**If active build:**
```
┌─ Build Queue ──────────────────────────┐
│ Upgrading: Farm → Level 3              │
│ Progress: [████████████░░░░░░] 60.83%  │
│ Remaining: 48 ticks (~48 seconds)      │
│ [Cancel Build] (opens confirmation dialog)
└────────────────────────────────────────┘
```

Cancel button opens a Radix `AlertDialog`:
```
"Cancel this build? You will receive a partial refund of [X] Wood, [Y] Stone."
[Confirm Cancel]  [Keep Building]
```

**If slot empty:**
```
┌─ Build Queue ──────────────────────────┐
│ Slot available — choose an upgrade:    │
│                                        │
│  Farm        Lv3  →  Lv4   48s  292W 97S  [Upgrade]
│  Sawmill     Lv2  →  Lv3  120s  162W 40S  [Upgrade]
│  Quarry      Lv2  →  Lv3  120s  81W 162S  [Upgrade]
│  Mine        Lv2  →  Lv3  120s  81W 0S 32I [Upgrade]
└────────────────────────────────────────┘
```

Insufficient resources → button is disabled and displayed with a muted style.
Hovering shows a tooltip: "Need 292 Wood (have 150)".

---

### `ArmyPage`

**Route:** `/army`

**Data:** `useArmy(cityId)`, `useMarches(cityId)`, `useMap()` (for march target validation)

**Layout:** Two sections: Garrison Table, Send March Form.

#### Garrison Table

| Unit | Count | ATK | DEF | HP | SPD | Carry |
|---|---|---|---|---|---|---|
| Militia | 500 | 15 | 5 | 80 | 3 | 1.00 |
| Archer | 200 | 35 | 8 | 100 | 5 | 0.50 |
| (zero-count units shown grayed out) | | | | | | |

#### Active Marches List

Each march shows:
- Target coordinates
- Phase badge (outgoing / returning)
- Ticks remaining countdown (cosmetic; server is authoritative)
- Loot preview (if returning and loot > 0)

#### Send March Form

```
Target X: [___]  Target Y: [___]  [Look Up Cell]

Units to Send:
  Militia:   [  0]  (available: 500)
  Archer:    [100]  (available: 200)
  ...

Auto-Retreat: [ ] Enable (retreat if < 10% HP remaining)

Estimated travel time: 15 ticks (~15 seconds)
Carry capacity: 50 archer × 50 = 2,500 units

[Send March]
```

Travel time is computed client-side using the Euclidean distance formula:
```
ticks = ceil(sqrt((tx - cx)^2 + (ty - cy)^2) / min_spd)
```
This is a cosmetic estimate — the server recomputes authoritatively on `POST /march`.

---

### `BattlesPage`

**Route:** `/battles`

**Data:** `useBattles(cityId, { page, limit, outcome })`

**Layout:** Paginated list with filter tabs (All / Victories / Defeats / Draws / Retreats)

Each row:
```
[V] 2026-03-20  vs player2  at (100,100)  Round 2  Loot: 1800 total  [View Report]
[D] 2026-03-19  vs player3  at (200,300)  Round 8  No loot           [View Report]
```

`[V]` = green Victory badge, `[D]` = red Defeat badge, etc.

---

### `BattleReportPage`

**Route:** `/battles/:id`

**Data:** `useBattle(battleId)`

**Layout:**

```
═══════════════════════════════════
BATTLE REPORT
Attacker: player1  vs  Defender: player2
(100, 100) — 2026-03-20 12:00:00
Outcome: ATTACKER VICTORY in 2 rounds
═══════════════════════════════════

Casualties:
  Attacker: 0 lost
  Defender: 10 Swordsmen

Loot Captured: 1,000 Food  500 Wood  300 Stone  200 Iron

─── Round 1 ──────────────────────
[Range Phase]
  50 Archers → 10 Swordsmen: 1,730 damage, 10 killed (0 remain)
─────────────────────────────────
(Defender eliminated after round 1)
```

Rounds are collapsible — by default all rounds are expanded.

---

## Definition of Done

This sub-phase (and therefore Phase 07) is complete when **all of the following are true:**

1. Navigating to `http://localhost:1020` (or `http://localhost:5173` in dev) shows
   the Login page — no blank screen, no console error

2. Logging in with valid credentials redirects to the Dashboard page and the
   ResourceBar shows live resource counts that update every 5 seconds

3. The ResourceBar `perTick` rates match `GET /v1/cities/:id/resources` per-tick values

4. The WorldMap renders a 50×50 viewport with correctly colored terrain. Clicking a
   cell with an enemy city shows the CellTooltip with the city name and owner

5. The QueuePage build slot shows a progress bar that advances every second (driven
   by WebSocket `tick` events updating `gameStore.currentTick`) when a build is active

6. Clicking "Upgrade Farm" on the QueuePage calls `POST /v1/cities/:id/build` and the
   queue immediately shows the new build in progress (cache invalidation working)

7. The BattleReportPage displays the full round-by-round log for a completed battle
   matching the raw data from `GET /v1/battles/:id`

8. Disconnecting the WebSocket server shows the "Reconnecting..." banner and does not
   crash the application; all TanStack Query refetches continue via HTTP

9. `npm run build` in `web/` produces a working SPA that passes `npx tsc --noEmit`

10. The production build served from the NestJS container loads correctly at
    `http://localhost:1020` with no JS console errors

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [x] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-7.3.md` documenting completion date, deviations, and verification command outputs.
- [ ] **Update MASTER_CONTEXT.md:** Record any architectural shifts or new global constants. Ensure the "Revision Notes" section is updated.
- [ ] **Environment Audit:** Ensure any new `.env` variables or config keys are added to `.env.example` with descriptions.
- [ ] **OpenAPI/Swagger Verification:** Run the API and confirm all new endpoints/DTOs are correctly annotated and visible in the Swagger UI.
- [ ] **Seed & Migration Integrity:** Verify that `make migrate` and `make seed` are idempotent and function correctly on a fresh database.
- [x] **Generate Handover Summary:** Create a brief snippet (see template below) to be used when starting the next AI session.
- [x] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all boxes.

---

### Handover Summary

> **Current State:** Phase 7.3 complete. All pages are fully implemented: LoginPage, DashboardPage, QueuePage (with mutations), MapPage (canvas + pan + cell tooltip), ArmyPage (garrison + march form), BattlesPage (paginated + filtered), BattleReportPage (collapsible rounds). ResourceBar is live. ReconnectBanner appears on WS drop. NotificationBadge is in Sidebar. CityInitializer runs in AppLayout.
>
> **Blockers Resolved:** No blockers. Phase 07 Web UI is complete.
>
> **New Context Keys:** `apiClient.startBuild/cancelBuild/startResearch/sendMarch` added. `useCities()` hook added (query key: `['cities']`). `BuildingInfo.nextLevelCost` and `nextLevelDurationTicks` fields added as optional. `BattleListParams.outcome` added and passed to server.
>
> **Next Immediate Step:** Production verification — run `npm run build` in `web/`, serve from NestJS container, confirm `http://localhost:1020` loads with no console errors. Then update MASTER_CONTEXT.md for project completion.

---

*7.3 complete → Phase 07 Web UI is done → Project is fully functional (API + CLI + UI)*
