# Phase 10.7 — Dashboard & Game State Display
### Sub-Phase of: 10 Frontend GUI Repair
### Surface the Current Tick, Wire Notification Dismissal, and Enrich the Dashboard

**Sub-Phase Status:** Complete
**Depends On:** Phase 10.1 (URL fixes so that player data loads correctly)
**Blocks:** Nothing — standalone improvement

---

## Prerequisite State

- [x] Phase 10.1 complete (getMe works; player data available)
- [x] WebSocket is confirmed to be delivering `tick` events (visible in browser WS inspector)
- [x] `game.store.ts` `currentTick` is confirmed to be updating via `useGameSocket`

---

## Scope

Several pieces of game state are tracked in the stores or delivered via WebSocket but
never surfaced to the player in the UI:

1. **`currentTick` is tracked but never displayed** — The game runs on a tick clock.
   The current tick number is updated via WebSocket but invisible to players.
2. **`clearNotifications` action is wired but never called** — The notification badge
   in the Sidebar can grow unboundedly; there is no way to dismiss all notifications.
3. **Dashboard lacks summary cards for key combat/progression metrics** — The Dashboard
   page shows resources and an overview, but does not surface: total army size, active
   marches count, active research name, or battle count.
4. **WebSocket connection status is shown in TopBar but not actionable** — When
   disconnected, the reconnect banner appears but the TopBar indicator doesn't explain
   what the player loses while offline (no tick events, no battle results push).

---

## Issue 1 — Display `currentTick` in the UI

### Where to Display

Add the tick counter to the `TopBar` component, to the right of the resource bar.
Display format: `Tick #<n>` — small, muted text that updates in real-time via Zustand
subscription.

```tsx
// In TopBar.tsx
const currentTick = useGameStore(s => s.currentTick);
// Render: <span className="text-xs text-muted-foreground">Tick #{currentTick}</span>
```

The `currentTick` value of `0` (initial state before first WebSocket message) should
display as `Tick #–` (em-dash) to indicate the value is not yet known.

### Additional Context

If the player hovers over the tick counter, show a tooltip:
"The game advances every <interval> seconds. Resource production, march arrivals,
and battle results are processed each tick."

The interval value is a `GAME_TICK_INTERVAL_MS` constant already used by the backend.
Hard-code the human-readable display value (e.g., "30 seconds") or read it from the
game store if it is broadcast via WebSocket.

---

## Issue 2 — Notification Dismissal ("Clear All")

### Current State

`game.store.ts` has:
- `notifications[]` — array of notification objects
- `markNotificationSeen(id)` — marks one as seen
- `clearNotifications()` — clears all — **never called anywhere**

The Sidebar shows a badge count of unseen notifications. Once notifications accumulate,
there is no way to clear them from the UI.

### Fix

In the notifications dropdown/panel (wherever notifications are currently displayed),
add a "Clear All" button that calls `useGameStore.getState().clearNotifications()`.

```
Notification panel
  Header: "Notifications" | "Clear All" button (right-aligned)
  [notification items...]
  Footer: if list is empty, show "No new notifications"
```

Additionally, ensure that `markNotificationSeen` is called when the user opens the
notification panel (mark all currently visible as seen), not only when they click
individual notifications.

---

## Issue 3 — Dashboard Summary Cards

### Current Dashboard State

The Dashboard currently shows:
- ResourceBar (via TopBar, always visible)
- Some combination of city/overview data

### Add the Following Summary Cards

| Card | Data Source | API Hook |
|---|---|---|
| Army Strength | Total units summed from `useArmy()` | `useArmy()` (already exists) |
| Active Marches | Count from `useMarches()` | `useMarches()` (already exists) |
| Active Research | Current research name + % progress | `useResearch()` (already exists) |
| Recent Battles | Count of battles in last 24h | `useBattles()` (already exists) |

All of these hooks already exist — they just aren't used on the Dashboard. The data
is fetched on the respective pages but not summarized anywhere.

### Dashboard Layout Target

```
DashboardPage
├── Welcome banner: "Welcome back, <username>. It's Tick #<n>."
├── Summary cards (2×2 grid):
│   ├── Army: "<N> total units in garrison"
│   ├── Marches: "<N> marches active" (or "No active marches")
│   ├── Research: "<TechName> — <X>% complete" (or "No research active")
│   └── Battles: "<N> battles in last 24h" (or "No recent battles")
└── (existing dashboard content below)
```

---

## Issue 4 — WebSocket Disconnect Context

### Current State

When the WebSocket disconnects, a `ReconnectBanner` appears with a spinner and
"Reconnecting…" text. Players don't know what they lose while offline.

### Fix

Enhance the ReconnectBanner text:

```
Before: "Reconnecting…"
After:  "Disconnected — tick events paused. Resource display may be stale. Reconnecting…"
```

This is a one-line copy change in `AppLayout.tsx` or the `ReconnectBanner` component.

---

## Files to Change

| File | Change |
|---|---|
| `web/src/components/layout/TopBar.tsx` | Add tick counter display with tooltip |
| `web/src/components/layout/Sidebar.tsx` (or notification panel) | Add "Clear All" button calling `clearNotifications()` |
| `web/src/components/layout/Sidebar.tsx` | Call `markNotificationSeen` on panel open for all visible notifications |
| `web/src/pages/DashboardPage.tsx` | Add 4 summary cards using existing hooks |
| `web/src/components/layout/AppLayout.tsx` | Update ReconnectBanner copy |

---

## Definition of Done

- [x] `TopBar` displays "Tick #<n>" — updates live when WebSocket delivers tick events
- [x] Tick counter shows "Tick #–" before first WebSocket message arrives
- [x] "Clear All" button in notification panel calls `clearNotifications()` and badge resets to 0
- [x] Notification panel marks all visible notifications as seen when opened
- [x] Dashboard shows 4 summary cards: Army, Marches, Research, Recent Battles
- [x] Dashboard welcome banner includes the player's username
- [x] ReconnectBanner copy explains what is affected while disconnected
- [x] No regressions in TopBar resource display or Sidebar navigation

---

## Completion Tasks

- [x] Create completion log at `roadmap/completion_logs/phase-10.7.md`
- [x] Begin Phase 10.8 (March Detail & Player Battle History)

---

*10.7 complete → begin 10.8 (March Detail & Player Battle History)*
