# Phase 10.2 Completion Log — Auth & Session Completeness

**Completed:** 2026-03-26
**Status:** Done

## Changes Made

### Issue 1 — Server-Side Logout

| File | Change |
|---|---|
| `web/src/api/client.ts` | Added `apiLogout(refreshToken)` — fire-and-forget `POST /v1/auth/logout` |
| `web/src/components/layout/Sidebar.tsx` | Imported `apiLogout`; `handleLogout` now reads `refreshToken` from store and calls `apiLogout` before `logout()` |

### Issue 2 — Null cityId Race After Login

| File | Change |
|---|---|
| `web/src/pages/LoginPage.tsx` | After `setTokens`, calls `apiClient.getMyCities()` and `setCityId(cities[0].id)` before navigating |
| `web/src/hooks/api.hooks.ts` | `useCities` now accepts optional `{ enabled?: boolean }` to support conditional fetching |
| `web/src/components/layout/AppLayout.tsx` | `CityInitializer` passes `enabled: !cityId` to `useCities` — skips the `GET /v1/cities` fetch when `cityId` is already populated |

### Issue 3 — OnboardingPage Crash on Direct Navigation

| File | Change |
|---|---|
| `web/src/pages/OnboardingPage.tsx` | Added `useEffect` guard: if `!city` (no location state), redirects to `/dashboard`. Also added synchronous `if (!city) return null` to prevent render before redirect fires. |

## Notes

- Logout is fire-and-forget by design: server unreachability does not block the client-side logout flow.
- `CityInitializer` is retained as a fallback for page refreshes (where `cityId` may already be in localStorage from a prior session) but now short-circuits when the store already has a cityId.
- The OnboardingPage guard is a safety redirect, not a data-fetch. The page is a one-time post-registration screen and has no server-sourced fallback data.

## Next Phase

Begin Phase 10.3 — Unit Training UI.
