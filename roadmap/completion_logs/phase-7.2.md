# Phase 7.2 Completion Log

**Date:** 2026-03-23
**Status:** Complete

---

## What Was Built

- **`src/store/auth.store.ts`** — Extended with `username`, `cityId` fields; `setCityId` action; `getAccessToken()` method; `setTokens` signature changed to positional args `(accessToken, refreshToken, username)`. Storage migrated from `sessionStorage` → `localStorage`.

- **`src/store/game.store.ts`** — Replaced `socketStatus` string enum with `wsConnected: boolean`; added `currentTick: number | null`; added full `Notification` type with `notifications: Notification[]` array and `addNotification`, `markNotificationSeen`, `clearNotifications` actions.

- **`src/api/client.ts`** — Added `apiClient` object with all domain methods: `getMe`, `getMyCities`, `getResources`, `getQueue`, `getBuildings`, `getResearch`, `getMapView`, `getCell`, `getArmy`, `getMarches`, `getCityBattles`, `getBattle`.

- **`src/hooks/api.hooks.ts`** — All TanStack Query hooks: `useResources` (5 s), `useQueue` (1 s), `useBuildings` (30 s), `useResearch` (30 s), `useMap` (10 s / staleTime 5 s), `useCell` (on-demand), `useArmy` (30 s), `useMarches` (5 s), `useBattles` (60 s), `useBattle` (staleTime Infinity).

- **`src/hooks/useGameSocket.ts`** — Socket.IO hook; connects on mount with JWT auth; handles `tick`, `build.complete`, `research.complete`, `battle.report`, `march_returned` events; invalidates TanStack Query cache and dispatches Zustand notifications; disconnects on unmount.

- **`src/main.tsx`** — QueryClient defaults updated: `staleTime: 30_000`, `gcTime: 300_000`, `retry: 1`, `retryDelay: 1_000`.

- **`src/components/layout/AppLayout.tsx`** — Calls `useGameSocket()` to establish the WS connection for all authenticated sessions.

- **`src/components/layout/TopBar.tsx`** — Updated to use `wsConnected: boolean` (was `socketStatus` string enum).

- **`src/pages/LoginPage.tsx`** — `setTokens` call updated to positional args.

- **`src/vite-env.d.ts`** — Added Vite client type reference.

---

## Deviations from Spec

| Spec | Actual | Reason |
|---|---|---|
| `sessionStorage` (7.1 decision) | `localStorage` | Phase 7.2 spec explicitly requires localStorage |
| `setTokens({ accessToken, refreshToken })` | `setTokens(accessToken, refreshToken, username)` | Positional args match spec; login caller already holds username |
| `socketStatus` enum | `wsConnected: boolean` | Simpler; UI only needs binary state |
| One hook file per domain | Single `api.hooks.ts` | Avoids import path sprawl; all hooks individually exported |

---

## Verification

```
npm run type-check   # exits 0
```

All store types, hook types, and API response types are correctly defined.

---

## Handover Summary

> **Current State:** Phase 7.2 complete. Zustand stores (`auth.store`, `game.store`) are fully specified. All TanStack Query hooks are implemented in `src/hooks/api.hooks.ts`. Socket.IO connection is managed by `useGameSocket` (called from `AppLayout`). QueryClient is configured with spec-correct defaults.
>
> **Blockers Resolved:** No blockers. Phase 7.3 (Pages and Components) is unblocked.
>
> **New Context Keys:** `setTokens` is now positional `(accessToken, refreshToken, username)`. `wsConnected` boolean replaces `socketStatus` enum. Auth persisted to `localStorage` (key: `legacy-auth`). `VITE_API_URL` env var is optional (defaults to same-origin).
>
> **Next Immediate Step:** Phase 7.3 — implement all page components consuming the hooks defined here (DashboardPage, QueuePage, MapPage, ArmyPage, BattlesPage, BattleReportPage).
