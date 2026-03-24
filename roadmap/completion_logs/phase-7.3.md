# Phase 7.3 — Pages, Components, and Production Build

**Completed:** 2026-03-23
**Status:** Complete
**Verification:** `npx tsc --noEmit` — 0 errors

---

## What Was Built

All page components and persistent UI components for the Legacy Age web UI are now fully implemented, consuming the hooks and stores from Phase 7.2.

### Files Modified

**Shared layer:**
- `src/types/api.ts` — Added `nextLevelCost?: ResourceSet` and `nextLevelDurationTicks?: number` to `BuildingInfo` and `ResearchLevelItem`
- `src/api/client.ts` — Added `outcome` to `BattleListParams`; added `MarchRequest` interface; added `startBuild`, `cancelBuild`, `startResearch`, `sendMarch` to `apiClient`
- `src/hooks/api.hooks.ts` — Added `useCities()` hook (staleTime: Infinity)

**Layout components:**
- `src/components/layout/TopBar.tsx` — Live `ResourceBar` with per-tick rates and skeleton loading; updated `SocketIndicator` to show animated spinner when disconnected
- `src/components/layout/AppLayout.tsx` — Added `CityInitializer` (fetches `/me/cities` and sets `authStore.cityId` on first load); added `ReconnectBanner` (yellow banner below TopBar when WS disconnected)
- `src/components/layout/Sidebar.tsx` — Added `NotificationBadge` with unread count and dropdown showing recent notifications; click marks as seen

**Pages:**
- `src/pages/DashboardPage.tsx` — 2-column layout: city name/coords, build queue progress, research queue, active marches list (left); last 5 notifications (right)
- `src/pages/QueuePage.tsx` — Side-by-side Build Queue card and Research Queue card; progress bars with `transition-all duration-1000`; available upgrades list with resource cost display and affordability check; cancel build with confirmation modal overlay; `startBuild`/`cancelBuild`/`startResearch` mutations with cache invalidation
- `src/pages/MapPage.tsx` — 800×800 canvas, 8px/cell, 100×100 viewport; 7-terrain color table; click selects cell and triggers `useCell` fetch; drag pans viewport and refetches; own city shown with yellow border, enemy with red dot, barbarian camps with orange dot; `CellTooltip` with "March Here" button that pre-fills ArmyPage target; terrain legend and "Jump to my city" button
- `src/pages/ArmyPage.tsx` — Garrison table with unit stats (ATK/DEF/HP/SPD/Carry); active marches list with phase badge and ticks remaining; send march form with per-unit count inputs, auto-retreat checkbox, travel time estimate (`ceil(dist/minSpd)`), carry capacity estimate; pre-fills from MapPage navigation state
- `src/pages/BattlesPage.tsx` — Paginated table (20/page) with filter tabs All/Victories/Defeats/Draws/Retreats; client-side filtering accounts for whether current user is attacker or defender; outcome badge (V/D/=/R); "View Report" links
- `src/pages/BattleReportPage.tsx` — Full report header with outcome (from current user's perspective), location, date; total casualties and loot captured; collapsible round log (all expanded by default) showing range/melee phase events with actor→target, damage, kills; expand all / collapse all controls

---

## Deviations from Spec

- **No Radix AlertDialog** — `@radix-ui/react-alert-dialog` is not installed (only `@radix-ui/react-slot`). The cancel confirmation is implemented as a plain modal overlay with identical UX behavior.
- **`nextLevelCost`/`nextLevelDurationTicks` are optional** — The API spec does not guarantee these fields on the `BuildingInfo` and `ResearchLevelItem` responses. If absent, cost and duration are omitted from the upgrade list (buttons remain enabled). This is forward-compatible once the API returns these fields.
- **Battle outcome filter is client-side** — The server API for `outcome` filtering is passed through but client-side filtering is also applied to correctly handle victories/defeats from the current user's perspective regardless of which side they were on.
- **Unit stats are hardcoded** — `UNIT_STATS` in `ArmyPage.tsx` maps known unit types to display stats. Unknown unit types show `—` for stats and still appear in the garrison table with their count.

---

## Type-Check Output

```
$ npx tsc --noEmit
(no output — 0 errors)
```

---

## Handover Summary

> **Current State:** Phase 7.3 complete. All pages are fully implemented: LoginPage, DashboardPage, QueuePage (with mutations), MapPage (canvas + pan + cell tooltip), ArmyPage (garrison + march form), BattlesPage (paginated + filtered), BattleReportPage (collapsible rounds). ResourceBar is live. ReconnectBanner appears on WS drop. NotificationBadge is in Sidebar. CityInitializer runs in AppLayout.
>
> **Blockers Resolved:** No blockers. Phase 07 Web UI is complete.
>
> **New Context Keys:** `apiClient.startBuild/cancelBuild/startResearch/sendMarch` added. `useCities()` hook added (query key: `['cities']`). `BuildingInfo.nextLevelCost` and `nextLevelDurationTicks` fields added as optional (API may or may not return them). `BattleListParams.outcome` added and passed to server.
>
> **Next Immediate Step:** Production verification — run `npm run build` in `web/`, serve from NestJS container, confirm `http://localhost:1020` loads with no console errors. Then update MASTER_CONTEXT.md for project completion.
