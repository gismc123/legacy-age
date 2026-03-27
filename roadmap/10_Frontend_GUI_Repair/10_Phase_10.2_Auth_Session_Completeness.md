# Phase 10.2 — Auth & Session Completeness
### Sub-Phase of: 10 Frontend GUI Repair
### Server-Side Logout, CityId Init Race, and Register/Onboarding Hardening

**Sub-Phase Status:** Complete
**Depends On:** Phase 10.1 (URL fixes applied)
**Blocks:** Nothing — standalone auth hardening

---

## Prerequisite State

- [x] Phase 10.1 complete
- [x] Backend `POST /v1/auth/logout` endpoint tested and confirmed working (accepts
  `{ refreshToken }` in body, revokes the token in Redis)

---

## Scope

Three auth/session gaps that are present but not immediately visible to a user:

1. **Logout does not call the server** — the backend's refresh token revocation is bypassed,
   leaving sessions alive in Redis until natural expiry.
2. **Brief null `cityId` window after login** — `cityId` is initialized by `AppLayout`'s
   `CityInitializer`, not during the login action itself, creating a small window where
   protected pages may fire API calls with a null city ID.
3. **`/onboarding` crashes silently without registration state** — navigating directly to
   `/onboarding` (e.g. refresh, shared link) renders an empty city card because it reads
   from `location.state` which is undefined on direct navigation.

---

## Issue 1 — Logout Does Not Revoke Server-Side Token

### Current Behavior

`Sidebar.tsx` logout button calls `authStore.logout()` only, which clears `localStorage`.
The `POST /v1/auth/logout` backend endpoint is never called. The user's refresh token
stays valid in Redis for its full TTL (typically 7 days). Any script that captured the
refresh token before logout can continue to obtain new access tokens.

### Fix

In `Sidebar.tsx` (or the logout handler), before calling `authStore.logout()`:

```
1. Read the current refreshToken from authStore
2. If refreshToken is not null:
   POST /v1/auth/logout  { refreshToken }
   (fire-and-forget — do not block UI on response; server failure should not block logout)
3. Call authStore.logout() to clear local state
4. Navigate to /login
```

The call should be fire-and-forget: if the server is unreachable, the user is still
logged out of the client. This matches industry-standard practice for SPA logout flows.

### Files Changed

| File | Change |
|---|---|
| `web/src/api/client.ts` | Add `logout(refreshToken: string)` method calling `POST /v1/auth/logout` |
| `web/src/components/layout/Sidebar.tsx` | Import and call `apiClient.logout()` before `authStore.logout()` |

---

## Issue 2 — Brief Null `cityId` After Login

### Current Behavior

After `LoginPage` successfully logs in, it redirects to `/dashboard`. `AppLayout` renders,
`CityInitializer` runs `useCities()`, and once the `GET /v1/cities` response arrives it
calls `authStore.setCityId(cities[0].id)`. Until that response arrives, `cityId` is `null`.
Any component that fires an API call on mount (e.g. `ResourceBar` calling `useResources`)
will call `GET /v1/cities/null/resources`, which returns HTTP 400 or 404.

### Fix

Move the city initialization into the login action itself:

```
LoginPage.handleSubmit:
  1. apiLogin(credentials) → { accessToken, refreshToken }
  2. authStore.setTokens(accessToken, refreshToken)
  3. GET /v1/cities using the new token
  4. authStore.setCityId(cities[0].id)
  5. Navigate to redirect target or /dashboard
```

`CityInitializer` in `AppLayout` should remain as a fallback for page refreshes (where
login has already happened and `cityId` is in `localStorage`). But it should short-circuit
and skip the fetch if `cityId` is already populated in the store.

### Files Changed

| File | Change |
|---|---|
| `web/src/pages/LoginPage.tsx` | After `setTokens`, call `getMyCities()` and `setCityId(cities[0].id)` before navigating |
| `web/src/components/layout/AppLayout.tsx` | `CityInitializer` — add early-return guard: `if (cityId) return null` to avoid redundant fetch |

---

## Issue 3 — OnboardingPage Crashes on Direct Navigation

### Current Behavior

`OnboardingPage` reads city data exclusively from `useLocation().state`:
```tsx
const { city } = location.state || {};
```
If `state` is undefined (direct URL navigation, page refresh, shared link), `city` is
undefined and the city card section renders nothing with no error boundary or message.

### Fix

Add a guard at the top of `OnboardingPage`:

```
1. Read location.state
2. If state is null or undefined OR state.city is missing:
   - Navigate to /dashboard (the user is already registered; just take them home)
3. Otherwise: render normally
```

This is a safety redirect, not a data-fetch — the onboarding page is a one-time
post-registration screen, not a persistent page with server-fetched data.

### Files Changed

| File | Change |
|---|---|
| `web/src/pages/OnboardingPage.tsx` | Add `useEffect` guard: if `!location.state?.city`, navigate to `/dashboard` |

---

## Definition of Done

- [x] Clicking Logout in Sidebar calls `POST /v1/auth/logout` (visible in Network tab) before clearing local state
- [x] After logout, the old refresh token cannot be used to obtain a new access token (verify by attempting `POST /v1/auth/refresh` with the captured token — expect HTTP 401)
- [x] After login, `cityId` is populated before `/dashboard` fully mounts (no `null` city ID in outgoing resource/queue requests in Network tab)
- [x] Navigating directly to `/onboarding` redirects to `/dashboard` instead of rendering an empty city card
- [x] `CityInitializer` does not re-fetch cities if `cityId` is already populated (no duplicate `GET /v1/cities` on page refresh)

---

## Completion Tasks

- [x] Create completion log at `roadmap/completion_logs/phase-10.2.md`
- [x] Begin Phase 10.3 (Unit Training UI)

---

*10.2 complete → begin 10.3 (Unit Training UI)*
