# Phase 6.1 — ApiClient Architecture — Completion Log

**Completed:** 2026-03-23
**Status:** Complete

---

## What Was Built

### New Files

- `client/package.json` — standalone Node.js project (name: `legacy-age-client`); deps: `dotenv`; devDeps: `typescript`, `@types/node`
- `client/tsconfig.json` — strict mode, `target: ES2022`, `module: CommonJS`, `moduleResolution: node`; `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns` all enabled
- `client/.env.example` — documents all five variables (`SERVER_URL`, `USERNAME`, `PASSWORD`, `CITY_ID`, `LOG_LEVEL`) with descriptions and example values
- `client/src/types/errors.ts` — `ApiError` (4xx, RFC 7807 fields), `ServerError` (5xx), `NetworkError` (connection failure; `retryable: true`)
- `client/src/types/api.ts` — all typed response interfaces: `ResourceSet`, `TokenPair`, `PlayerMe`, `CityListItem`, `CityDetail`, `ResourcesResponse`, `QueueItem`, `CityQueue`, `CancelResult`, `ResearchLevelItem`, `CellDetail` (with `ResourceBonus`, `CellOccupant`, `BarbarianCamp`), `MapSearchResult`, `MarchDetail`, `BattleEvent`, `BattleRound`, `BattleReport`, `BattleListResponse`
- `client/src/config.ts` — loads `.env` via `dotenv`; validates all required keys at startup; exports a typed `config` const
- `client/src/api-client.ts` — `ApiClient` class; `tokenProvider` callback pattern; private `request<T>` with envelope unwrapping; all 22 public methods across Auth, Players, Queues, Map, Military, and Battles

### Intentionally Deferred (future sub-phases)

- `client/src/auth.ts` — token lifecycle / refresh loop (Phase 6.2)
- `client/src/utils/sleep.ts` — `waitTicks`, `pollUntil` (Phase 6.2)
- `client/src/scripts/` — runnable automation scripts (Phase 6.3)
- `client/src/utils/display.ts` — terminal output helpers (Phase 6.3)

---

## Architecture Notes

### `tokenProvider` callback pattern

`ApiClient` takes `() => Promise<string | null>` rather than storing a token directly. This means the refresh logic (Phase 6.2) can update the token in one place and all in-flight requests automatically get the new token on the next call — no coupling between the HTTP layer and the auth layer.

### Envelope unwrapping

`request<T>` returns `envelope.data as T`. Callers receive the typed payload directly; the `{ ok, data, meta }` wrapper is invisible above the client layer.

### Error classification

| Condition | Class thrown |
|---|---|
| `fetch()` throws (network failure) | `NetworkError` (`retryable: true`) |
| HTTP 401 | `ApiError(401, ...)` |
| HTTP 402–499 | `ApiError(status, RFC 7807 fields)` |
| HTTP 5xx | `ServerError(status, statusText)` |

---

## Deviations from Spec

None. All DoD items delivered as specified.

---

## Verification

### TypeScript compilation

```
cd client/
npm install
npx tsc --noEmit
# Exit: 0 (zero errors, zero warnings)
```

### DoD checklist

1. ✅ `client/` is a standalone Node.js project with its own `package.json` and `tsconfig.json`; no shared imports from the server project
2. ✅ `ApiError`, `ServerError`, `NetworkError` defined with all specified properties
3. ✅ `ApiClient.request<T>` unwraps `{ ok, data, meta }` envelope and returns only `data`
4. ✅ `ApiClient.request<T>` throws `ApiError` for 4xx with `type`, `title`, `detail` from RFC 7807 body
5. ✅ All 22 public methods defined; `npx tsc --noEmit` exits 0
6. ✅ All typed interfaces in `types/api.ts` match the server response shapes from Phases 02–05
7. ✅ `npx tsc --noEmit` exits 0 from the `client/` directory

---

## New Environment Variables / Config Keys

No new server-side `.env` variables. Client-side variables documented in `client/.env.example`:

| Variable | Required | Default | Description |
|---|---|---|---|
| `SERVER_URL` | YES | — | Base URL of the API |
| `USERNAME` | YES | — | Player username |
| `PASSWORD` | YES | — | Player password |
| `CITY_ID` | YES | — | Primary city UUID |
| `LOG_LEVEL` | NO | `info` | Verbosity level |

---

## Handover Summary

> **Current State:** Phase 6.1 complete. `client/` is a standalone TypeScript project.
> `ApiClient` wraps all 22 game endpoints, unwraps the `{ ok, data, meta }` envelope
> transparently, and throws typed errors for 4xx, 5xx, and network failures.
> `config.ts` loads from `client/.env` and validates required vars at startup.
>
> **Blockers Resolved:** Phase 6.2 (Auth/Token Lifecycle) is unblocked. The
> `tokenProvider` callback slot in `ApiClient`'s constructor is ready to receive
> the token manager that 6.2 will build.
>
> **New Context Keys:** Five client-side env vars documented in `client/.env.example`
> (`SERVER_URL`, `USERNAME`, `PASSWORD`, `CITY_ID`, `LOG_LEVEL`). No new server vars.
>
> **Next Immediate Step:** Phase 6.2 — Auth and Token Lifecycle. Implement `auth.ts`
> with `login()`, a refresh loop, and the `tokenProvider` factory that gets passed
> into `ApiClient`. Then implement `utils/sleep.ts` (`waitTicks`, `pollUntil`).
