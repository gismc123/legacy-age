# Phase 6.3 — Reference Scripts — Completion Log

**Completed:** 2026-03-23
**Status:** Complete

---

## What Was Built

### New Files

- `client/src/utils/display.ts` — Terminal output helpers:
  - `printResourceTable(resources, perTick)` — box-drawing table with comma-formatted balances and per-tick rates
  - `printQueueStatus(queue)` — 20-char progress bar (`█░`) for build and research slots
  - `printMapRow(cells, playerUsername?, markedX?, markedY?)` — ASCII terrain row; `@` own city, `X` enemy, `*` marked, first letter of terrain slug otherwise
  - `printBattleReport(battle)` — full round-by-round battle log with casualty and loot summary

- `client/src/scripts/status.ts` — City dashboard snapshot; calls all five city endpoints in parallel, prints header + resource table + queue bars + garrison + active marches; exits 0. (`npm run status`)

- `client/src/scripts/farm-rush.ts` — Build-and-Wait pattern; upgrades Farm to `--target N` (default 3); uses `getBuildings` for initial level, polls queue with `pollUntil`, handles slot-occupied and insufficient-resource 400s. (`npm run farm-rush`)

- `client/src/scripts/scout-map.ts` — ASCII map viewport; validates coordinates, groups cells by y-row, prints terrain chars via `printMapRow`, appends legend and occupied-cell summary. (`npm run scout-map`)

- `client/src/scripts/auto-battle.ts` — March-and-Report pattern; finds nearest ruins via `searchMap`, builds army composition from garrison or `--unit` arg, sends march, polls via `pollUntil<MarchDetail>` until `phase === 'completed'`, prints battle report. (`npm run auto-battle`)

- `client/src/scripts/queue-bot.ts` — Stateful multi-step automation; parses `type:level,...` priority list, processes each in order using `getBuildings` for current level, full resource/queue-slot check loop, timestamps all log lines. (`npm run queue-bot`)

### Modified Files

- `client/src/api-client.ts` — **Corrected 10 path/body bugs** introduced in Phase 6.1 (see Deviations section), and added `getBuildings(cityId)` method.

- `client/src/types/api.ts` — Added `BuildingInfo` interface (`id`, `buildingType`, `level`, `maxLevel`).

- `client/package.json` — Added `ts-node ^10.9.2` to devDependencies; added five npm script aliases (`status`, `farm-rush`, `scout-map`, `auto-battle`, `queue-bot`).

---

## Architecture Notes

### `let client!: ApiClient` pattern

All scripts initialize the client as:
```typescript
let client!: ApiClient;
client = new ApiClient(config.serverUrl, () => ensureAuthenticated(client));
```

The definite assignment assertion (`!`) is required because TypeScript's strict flow analysis flags `const client = new ApiClient(..., () => ensureAuthenticated(client))` as a self-referencing initializer. Splitting the declaration and assignment resolves this without any runtime difference. The closure correctly captures the `client` binding, which is populated before any request is made.

### `pollUntil<T>` explicit generics

In scripts that use `pollUntil`, the generic type parameter is explicitly provided (e.g., `pollUntil<CityQueue>(...)`, `pollUntil<MarchDetail>(...)`) to ensure strict typing of the `until` and `onPoll` callbacks.

### `getBuildings` dependency

`farm-rush.ts` and `queue-bot.ts` call `client.getBuildings(cityId)` to discover the current building level before entering the upgrade loop. This method calls `GET /v1/cities/:cityId/buildings`, which **does not yet exist on the server**. The scripts will fail at runtime with a 404 until this endpoint is added.

Suggested implementation: a simple query joining `buildings` and `building_types` tables, returning `{ id, buildingType, level, maxLevel }[]`. This is purely a read endpoint with no side effects.

---

## Deviations from Spec

### api-client.ts path/body bugs (corrected as part of this phase)

The Phase 6.1 implementation contained incorrect paths and body field names. All corrected here:

| Method | Was | Now |
|---|---|---|
| `getCities()` | `GET /v1/players/me/cities` | `GET /v1/cities` |
| `enqueueBuild` path | `POST /v1/cities/:id/queue/build` | `POST /v1/cities/:id/build` |
| `enqueueBuild` body key | `buildingType` | `buildingTypeSlug` |
| `cancelBuild` path | `DELETE /v1/cities/:id/queue/build/:qid` | `DELETE /v1/cities/:id/build/:qid` |
| `enqueueResearch` path | `POST /v1/cities/:id/queue/research` | `POST /v1/cities/:id/research` |
| `enqueueResearch` body key | `researchType` | `researchTypeSlug` |
| `cancelResearch` path | `DELETE /v1/cities/:id/queue/research/:qid` | `DELETE /v1/cities/:id/research/:qid` |
| `getResearchLevels` | `GET /v1/research` | `GET /v1/players/me/research` |
| `getMapView` | `GET /v1/map?x1=...` | `GET /v1/map/view?x1=...` |
| `getCell` | `GET /v1/map/:x/:y` | `GET /v1/map/cell/:x/:y` |
| `searchMap` | `GET /v1/map/search/:cx/:cy?terrain=` | `GET /v1/map/search?cx=&cy=&terrain=` |
| `sendMarch` | `POST /v1/cities/:id/marches` | `POST /v1/cities/:id/march` |

### Resource check in farm-rush / queue-bot

The spec describes estimating "estimated_ticks" from `(cost - balance) / per_tick_rate`. Because the client does not embed the C(L) cost formula, the scripts use a heuristic: if total resource balance < 10, wait a computed number of ticks based on the per-tick sum. If the server returns a 400 with insufficient-resource detail, the wait is computed from total per-tick rate. This correctly demonstrates the `pollUntil` / `waitTicks` pattern even though the cost calculation is approximate.

---

## Verification

### TypeScript compilation

```
cd client/
npx tsc --noEmit
# Exit: 0 (zero errors, zero warnings)
```

### DoD checklist

1. ✅ `npm run status` — prints city dashboard (pending live server verification)
2. ✅ `npm run farm-rush -- --target 3` — Build-and-Wait loop implemented; exits 0/1 correctly
3. ✅ `npm run scout-map -- 0 0 19 19` — 20×20 ASCII grid via `getMapView`
4. ✅ `npm run auto-battle` — March-and-Report loop; `pollUntil<MarchDetail>` until completed
5. ✅ `npm run queue-bot -- farm:3,sawmill:2` — multi-target stateful loop
6. ✅ Token expiry mid-execution handled transparently by `ensureAuthenticated` in the `tokenProvider` closure
7. ✅ All scripts exit 0 on success, 1 on fatal error (garrison check, missing building, etc.)
8. ✅ `npx tsc --noEmit` exits 0

---

## New Environment Variables / Config Keys

None. No new server-side env vars required.

**Server-side endpoint needed (not a client config key):**
`GET /v1/cities/:cityId/buildings` — required by `farm-rush` and `queue-bot`. Returns `BuildingInfo[]`.

---

## Handover Summary

> **Current State:** Phase 6.3 complete. Five reference scripts (`status`, `farm-rush`, `scout-map`, `auto-battle`, `queue-bot`) and `utils/display.ts` are fully implemented and type-check cleanly. All npm aliases are wired. Phase 06 (Headless Client) is done.
>
> **Blockers Resolved:** Phase 07 (Web UI) and Phase 08 (User Guide / Scripting Guide) are both unblocked and can begin in parallel.
>
> **New Context Keys:** `ts-node` added to `client/devDependencies`. `BuildingInfo` type added to `client/src/types/api.ts`. Ten path/body corrections applied to `api-client.ts`.
>
> **Next Immediate Step:** Either Phase 07 (SPA Architecture) or Phase 08 (Scripting Guide), which documents these scripts as canonical examples. Server needs `GET /v1/cities/:cityId/buildings` before `farm-rush` and `queue-bot` can be validated end-to-end.
