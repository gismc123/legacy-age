# Phase 10.1 Completion Log — API URL Fixes

**Completed:** 2026-03-26
**Status:** Done

## Changes Made

Single file modified: `web/src/api/client.ts`

| Method | Old path | Corrected path |
|---|---|---|
| `getMe` | `/me` | `/players/me` |
| `getMapView` | `/map?x1=…` | `/map/view?x1=…` |
| `getCell` | `/map/${x}/${y}` | `/map/cell/${x}/${y}` |

## Nature of Bugs

These were silent URL mismatches, not logic bugs. The frontend issued HTTP requests to paths with no matching route handler. The backend returned HTTP 404; React Query surfaced the result as a query error; the pages rendered empty with placeholders. No console warning indicated the wrong URL was being called because the fetch itself succeeded at the network level.

The hooks, stores, and page components were all correctly structured — only the three URL strings were wrong.

## Impact Fixed

- `SettingsPage` `EmailSection` and `AccountInfoSection` now load current email and account creation date (were stuck on `…` placeholders).
- `MapPage` canvas now receives terrain data and renders tiles (was a solid dark/empty background).
- `MapPage` cell inspector now populates on tile click.
- `ArmyPage` "Look Up Cell" now returns cell data successfully.

## Next Phase

Begin Phase 10.2 — Auth & Session Completeness.
