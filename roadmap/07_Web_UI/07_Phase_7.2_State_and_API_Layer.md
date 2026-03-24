# Phase 7.2 — State Management and API Layer
### Sub-Phase of: 07 Web UI
### Zustand Stores, TanStack Query Hooks, and WebSocket Integration

**Sub-Phase Status:** Complete
**Depends On:** 7.1 (project scaffold, dependencies installed, directory structure created)
**Blocks:** 7.3 (Pages and Components — all pages consume the hooks defined here)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [x] `web/` project structure is established (7.1)
- [x] All dependencies are installed: Zustand, TanStack Query, Socket.IO client
- [x] `api/client.ts` file exists (even if empty — this sub-phase fills it)
- [x] The auth store shell exists in `store/auth.store.ts`
- [x] The game server is running with all Phase 02–05 APIs active

---

## Scope

This sub-phase covers the complete data layer for the web UI: the API client wrapper
(browser-adapted version of the headless client), both Zustand stores, all TanStack
Query hooks, and the WebSocket hook. No UI components are built here — only the
data infrastructure.

---

## Part 1: `api/client.ts` — Browser API Client

This mirrors the headless `ApiClient` from Phase 6.1, adapted for the browser:
- Uses `fetch` (standard in browsers)
- Reads tokens from the Zustand auth store, not a file
- Auto-refreshes tokens using the Zustand store actions

### Key Differences from the Headless Client

| Aspect | Headless Client | Browser Client |
|---|---|---|
| Token storage | `.tokens.json` file | Zustand `auth.store` + `localStorage` |
| Token provider | `ensureAuthenticated()` | Zustand `auth.store.getAccessToken()` |
| Error display | `console.error` + `process.exit` | Throw errors → TanStack Query catches them |
| Retry behavior | Manual in script logic | TanStack Query `retry` config |

### Auto-Refresh Logic (Browser)

```
FUNCTION request<T>(method, path, body):

  token = authStore.accessToken

  response = await fetch(baseUrl + path, {
    method, headers: { Authorization: `Bearer ${token}`, ... }, body
  })

  IF response.status == 401:
    // Try to refresh
    TRY:
      newTokens = await fetch('/v1/auth/refresh', {
        body: { refreshToken: authStore.refreshToken }
      })
      authStore.setTokens(newTokens)
      // Retry original request once with new token
      RETURN request(method, path, body)
    CATCH:
      // Refresh failed — redirect to login
      authStore.logout()
      navigate('/login')
      THROW new AuthError("Session expired")

  // Parse and unwrap envelope
  envelope = await response.json()
  RETURN envelope.data as T
```

---

## Part 2: Zustand Stores

### `store/auth.store.ts`

**State shape:**
```typescript
{
  accessToken:   string | null,
  refreshToken:  string | null,
  username:      string | null,
  cityId:        string | null,
}
```

**Actions:**
```typescript
setTokens(accessToken: string, refreshToken: string, username: string): void
setCityId(cityId: string): void
logout(): void           // clears all fields and localStorage
getAccessToken(): string | null
isAuthenticated(): boolean
```

**Persistence:** `zustand/middleware/persist` with `localStorage` as the storage
backend. Key: `legacy-auth`. This means tokens survive browser refreshes.

**Auto-logout on invalid token:** On app initialization (`App.tsx`):
```
const expiresAt = parseJWTExpiry(authStore.accessToken)
if (expiresAt && Date.now() > expiresAt - 60000 && !authStore.refreshToken):
  authStore.logout()
```
(If both tokens are expired at startup, force re-login.)

**What is NOT stored in the auth store:**
- Game state (resources, buildings, etc.) — TanStack Query manages this
- WebSocket connection — `useGameSocket` hook manages this

---

### `store/game.store.ts`

**State shape:**
```typescript
{
  currentTick:   number | null,
  wsConnected:   boolean,
  notifications: Notification[],
}

Notification = {
  id:      string (UUID)
  type:    'build_complete' | 'research_complete' | 'battle_report' | 'march_returned'
  message: string
  tick:    number
  seenAt:  Date | null
}
```

**Actions:**
```typescript
setCurrentTick(tick: number): void
setWsConnected(connected: boolean): void
addNotification(notification: Omit<Notification, 'id' | 'seenAt'>): void
markNotificationSeen(id: string): void
clearNotifications(): void
```

**Notifications are NOT persisted** (in-memory only). They reset on page refresh.
The notification count badge in the sidebar shows unseen notifications.

---

## Part 3: TanStack Query Hooks

A `QueryClient` is initialized at the application root with global defaults.

**Global QueryClient config:**
```
staleTime:    30000   // Data is fresh for 30s before background refetch
gcTime:       300000  // Cached data kept in memory for 5 minutes after last use
retry:        1       // Retry failed requests once
retryDelay:   1000    // 1 second before retry
```

### Hook Definitions

Each hook wraps one TanStack Query call. The query key includes all parameters so
cache entries are distinct per city/battle/etc.

---

**`useResources(cityId: string)`**
```
queryKey:       ['resources', cityId]
queryFn:        client.getResources(cityId)
refetchInterval: 5000   (5 seconds)
staleTime:      0       (always refetch in background)
Invalidated by: 'build.complete' WebSocket event
```

---

**`useQueue(cityId: string)`**
```
queryKey:        ['queue', cityId]
queryFn:         client.getQueue(cityId)
refetchInterval: 1000    (1 second — queue countdown needs high frequency)
staleTime:       0
Invalidated by:  'build.complete', 'research.complete' WebSocket events
```

---

**`useBuildings(cityId: string)`**
```
queryKey:        ['buildings', cityId]
queryFn:         client.getBuildings(cityId)   // Phase 02 endpoint
refetchInterval: 30000   (30 seconds — building levels rarely change)
Invalidated by:  'build.complete' WebSocket event
```

---

**`useMap(x1, y1, x2, y2)` — Viewport**
```
queryKey:        ['map', x1, y1, x2, y2]
queryFn:         client.getMapView(x1, y1, x2, y2)
refetchInterval: 10000   (10 seconds)
staleTime:       5000    (5 seconds — matches server Redis TTL)
Invalidated by:  No WS event; periodic refetch is sufficient
```

---

**`useCell(x, y)` — Single Cell**
```
queryKey:        ['cell', x, y]
queryFn:         client.getCell(x, y)
refetchInterval: false   (on-demand only; fetched when user clicks a cell)
staleTime:       5000
```

---

**`useArmy(cityId: string)`**
```
queryKey:        ['army', cityId]
queryFn:         client.getArmy(cityId)
refetchInterval: 30000
Invalidated by:  'march_returned' WebSocket event
```

---

**`useMarches(cityId: string)`**
```
queryKey:        ['marches', cityId]
queryFn:         client.getMarches(cityId)
refetchInterval: 5000    (active marches countdown)
Invalidated by:  'battle.report' WebSocket event
```

---

**`useBattles(cityId, params)`**
```
queryKey:        ['battles', cityId, params]
queryFn:         client.getCityBattles(cityId, params)
refetchInterval: 60000
Invalidated by:  'battle.report' WebSocket event
```

---

**`useBattle(battleId)`**
```
queryKey:        ['battle', battleId]
queryFn:         client.getBattle(battleId)
refetchInterval: false   (battles are immutable after creation)
staleTime:       Infinity
```

---

## Part 4: `hooks/useGameSocket.ts`

The WebSocket hook establishes the Socket.IO connection, joins the player's room,
and connects WebSocket events to both the Zustand store and the TanStack Query cache.

### Connection Logic

```
FUNCTION useGameSocket():

  ON MOUNT:
    token = authStore.accessToken
    IF token is null: RETURN (no connection without auth)

    socket = io(SERVER_URL, {
      auth: { token },
      transports: ['websocket']
    })

    socket.on('connect', () => {
      gameStore.setWsConnected(true)
      queryClient.invalidateQueries()  // Re-fetch all stale data on reconnect
    })

    socket.on('disconnect', () => {
      gameStore.setWsConnected(false)
    })

    socket.on('tick', (data: { tick: number }) => {
      gameStore.setCurrentTick(data.tick)
    })

    socket.on('build.complete', (data: { buildingType, newLevel, cityId }) => {
      queryClient.invalidateQueries(['queue', data.cityId])
      queryClient.invalidateQueries(['buildings', data.cityId])
      queryClient.invalidateQueries(['resources', data.cityId])
      gameStore.addNotification({
        type: 'build_complete',
        message: `${data.buildingType} reached level ${data.newLevel}`,
        tick: gameStore.currentTick
      })
    })

    socket.on('research.complete', (data: { researchType, newLevel }) => {
      queryClient.invalidateQueries(['research'])
      gameStore.addNotification({ type: 'research_complete', ... })
    })

    socket.on('battle.report', (data: { marchId, battleId, cityId }) => {
      queryClient.invalidateQueries(['marches', data.cityId])
      queryClient.invalidateQueries(['battles', data.cityId])
      queryClient.invalidateQueries(['army', data.cityId])
      gameStore.addNotification({ type: 'battle_report', ... })
    })

    socket.on('march_returned', (data: { marchId, cityId }) => {
      queryClient.invalidateQueries(['army', data.cityId])
      queryClient.invalidateQueries(['resources', data.cityId])
      gameStore.addNotification({ type: 'march_returned', ... })
    })

  ON UNMOUNT:
    socket.disconnect()
```

### Graceful Degradation

If the WebSocket connection drops:
- `gameStore.wsConnected = false`
- A "Reconnecting..." banner appears in the TopBar (implemented in 7.3)
- TanStack Query's `refetchInterval` continues polling via HTTP — no game state is lost
- On reconnect: `queryClient.invalidateQueries()` re-fetches all data

**WebSocket is an enhancement, not a requirement.** All game state is also accessible
via HTTP polling. A user on a restricted network that blocks WebSocket connections still
plays the game — with slightly delayed notifications.

---

## Scripting/Headless Compatibility

This sub-phase is about the browser client. The scripting/headless compatibility note
applies to the build and CI process:

**Verifying the data layer without a browser (Node.js test):**
```bash
# The API hooks are pure functions — they can be tested outside React
# using @testing-library/react or a custom test harness
cd web/
npm run test  # Runs vitest tests for store actions and query hook behavior
```

**Store actions must be testable without a DOM:**
- Zustand stores are plain JavaScript objects — they can be instantiated and tested
  in any Node.js test environment
- TanStack Query hooks require a `QueryClientProvider` wrapper but work in a
  jsdom test environment (no real browser needed)

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `authStore.setTokens()` persists to `localStorage` and survives a browser refresh

2. `authStore.logout()` clears `localStorage` and the store state; the AuthGuard
   redirects to `/login` on next render

3. `useResources(cityId)` returns correct resource balances matching
   `GET /v1/cities/:id/resources` on the live server

4. `useQueue(cityId)` returns `{ build: null, research: null }` when no builds are active

5. The WebSocket hook connects and the `gameStore.currentTick` increments every second

6. A `build.complete` WebSocket event triggers cache invalidation for `useQueue` and
   `useBuildings` — verified: initiate a level-1 → level-2 build, wait for completion,
   observe the queue component updates without a manual page refresh

7. Disconnecting the WebSocket (e.g., `docker stop redis`) sets `gameStore.wsConnected = false`
   and does not crash the application

8. `npm run type-check` exits code 0 (all store types, hook types, and API response
   types are correctly defined)

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [x] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-7.2.md` documenting completion date, deviations, and verification command outputs.
- [x] **Update MASTER_CONTEXT.md:** Record any architectural shifts or new global constants. Ensure the "Revision Notes" section is updated.
- [x] **Environment Audit:** No new required env vars. `VITE_API_URL` is optional (defaults to same-origin empty string); documented in `web/.env.development`.
- [x] **OpenAPI/Swagger Verification:** Phase 7.2 is purely frontend — no new server endpoints or DTOs were added. Existing Swagger annotations are unaffected.
- [x] **Seed & Migration Integrity:** Phase 7.2 is purely frontend — no new migrations or seed data required.
- [x] **Generate Handover Summary:** Included in `roadmap/completion_logs/phase-7.2.md`.
- [x] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all boxes.

---

### Handover Summary (for next AI session)
> **Current State:** Phase 7.2 complete. `web/src/store/auth.store.ts` and `game.store.ts` are fully specified. All TanStack Query hooks live in `src/hooks/api.hooks.ts`. Socket.IO is managed by `useGameSocket` (called from `AppLayout`). `npm run type-check` exits 0.
>
> **Blockers Resolved:** Root ESLint config now ignores `web/**`; lint-staged scoped to `src/**/*.ts` so the NestJS ESLint config no longer runs against React files. `vite-env.d.ts` added so `import.meta.env` is typed.
>
> **New Context Keys:** `setTokens` is positional `(accessToken, refreshToken, username)`. `wsConnected: boolean` replaces `socketStatus` string enum. Auth persists to `localStorage` (key: `legacy-auth`). `VITE_API_URL` env var is optional (defaults to same-origin).
>
> **Next Immediate Step:** Phase 7.3 — implement all page components (DashboardPage, QueuePage, MapPage, ArmyPage, BattlesPage, BattleReportPage) consuming the hooks defined in `src/hooks/api.hooks.ts`.

---

*7.2 complete → begin 7.3 (Pages and Components)*
