# Phase 10.1 — API URL Fixes (Critical Bugs)
### Sub-Phase of: 10 Frontend GUI Repair
### Fix Three Broken API Paths That Make Map and Settings Non-Functional

**Sub-Phase Status:** Complete
**Depends On:** Phase 9.1 (backend is complete and routes are stable)
**Blocks:** 10.6 (Map Page Fixes — map won't render until URL is corrected), 10.7 (Settings reads won't work until getMe is fixed)

---

## Prerequisite State

- [x] The backend is running and all routes respond correctly at the documented paths
- [x] `web/src/api/client.ts` has been read and all three broken lines identified

---

## Scope

Three API client methods in `web/src/api/client.ts` call wrong URL paths. These are
silent failures — the frontend makes HTTP requests that 404, React Query treats the
response as an error, and the page renders empty. No console warning surfaces the
mismatch because the fetch itself succeeds (returns HTTP 404) without throwing.

This sub-phase fixes all three paths and verifies each in the browser DevTools Network tab.

---

## Root Cause Analysis

### Bug 1 — `getMe` calls `/v1/me` instead of `/v1/players/me`

```
// BROKEN — current code
api.get('/me')

// CORRECT
api.get('/players/me')
```

The backend `PlayersController` is decorated `@Controller('v1/players')` and its
self-endpoint is `@Get('me')`. The full resolved path is therefore `GET /v1/players/me`.
The frontend constructs `GET /v1/me`, which has no matching route handler. Every call
to `apiClient.getMe()` returns HTTP 404.

**Impact:** `SettingsPage` — both `EmailSection` and `AccountInfoSection` — always
shows `…` placeholders. The current email and account creation date never load.
The `PATCH /v1/players/me` save calls use a different code path that happens to be
correct, so saves work while reads don't, creating a confusing asymmetry.

---

### Bug 2 — `getMapView` calls `/v1/map?x1=…` instead of `/v1/map/view?x1=…`

```
// BROKEN — current code
api.get(`/map?x1=${x1}&y1=${y1}&x2=${x2}&y2=${y2}`)

// CORRECT
api.get(`/map/view?x1=${x1}&y1=${y1}&x2=${x2}&y2=${y2}`)
```

The `MapController` is `@Controller('v1/map')` and the viewport endpoint is `@Get('view')`.
The full path is `GET /v1/map/view`. The frontend calls `GET /v1/map` (the root of the
controller), which has no route. The map canvas on `MapPage` will always be empty because
`useMap()` never receives terrain data.

**Impact:** `MapPage` renders a solid dark/empty canvas at all times. Terrain, cities,
and march overlays never appear. This is the most visible broken feature in the entire UI.

---

### Bug 3 — `getCell` calls `/v1/map/:x/:y` instead of `/v1/map/cell/:x/:y`

```
// BROKEN — current code
api.get(`/map/${x}/${y}`)

// CORRECT
api.get(`/map/cell/${x}/${y}`)
```

The `MapController` cell endpoint is `@Get('cell/:x/:y')`, so the full path is
`GET /v1/map/cell/X/Y`. The frontend omits the `cell/` segment.

**Impact:**
- `MapPage` click-to-inspect tooltip never loads cell data (clicking a map tile
  shows a loading spinner forever or nothing).
- `ArmyPage` "Look Up Cell" button in the march form always returns an error,
  so players cannot verify target coordinates before sending a march.

---

## Files to Change

| File | Line(s) | Change |
|---|---|---|
| `web/src/api/client.ts` | `getMe` method | `/me` → `/players/me` |
| `web/src/api/client.ts` | `getMapView` method | `` `/map?x1=…` `` → `` `/map/view?x1=…` `` |
| `web/src/api/client.ts` | `getCell` method | `` `/map/${x}/${y}` `` → `` `/map/cell/${x}/${y}` `` |

Only `web/src/api/client.ts` is modified. No store, hook, or page changes are required —
the hooks that call these methods are correctly structured; only the URL is wrong.

---

## Verification Steps

After applying fixes, verify each endpoint in the browser DevTools Network tab:

1. **`getMe`:** Navigate to `/settings`. Open Network tab. A `GET /v1/players/me`
   request must return HTTP 200 with a JSON body containing `id`, `username`, `email`,
   `createdAt`. The Settings page fields must populate (not show `…`).

2. **`getMapView`:** Navigate to `/map`. Open Network tab. A `GET /v1/map/view?x1=…`
   request must return HTTP 200 with a JSON array of cell objects. The canvas must
   render terrain tiles (not remain a solid dark background).

3. **`getCell`:** On `/map`, click any rendered terrain tile. A `GET /v1/map/cell/X/Y`
   request must return HTTP 200 with the cell's terrain, occupant, and coordinate data.
   The tooltip/inspector panel must populate. On `/army`, use the "Look Up Cell" input —
   submitting coordinates must return HTTP 200 and display the cell info.

---

## Definition of Done

- [x] `web/src/api/client.ts` — `getMe` path corrected to `/players/me`
- [x] `web/src/api/client.ts` — `getMapView` path corrected to include `/view`
- [x] `web/src/api/client.ts` — `getCell` path corrected to include `cell/`
- [x] Settings page displays current email and account info without `…` placeholders
- [x] Map page canvas renders terrain data (not a solid dark background)
- [x] Map page cell inspector populates on tile click
- [x] Army page "Look Up Cell" returns cell data successfully
- [x] No regressions in other API calls (login, resources, queue, army, battles all still work)

---

## Completion Tasks

When all Definition of Done items are checked:

- [x] Create completion log at `roadmap/completion_logs/phase-10.1.md`
- [x] Note in the log that these were silent URL mismatches, not logic bugs
- [x] Begin Phase 10.2 (Auth & Session Completeness)

---

*10.1 complete → begin 10.2 (Auth & Session Completeness)*
