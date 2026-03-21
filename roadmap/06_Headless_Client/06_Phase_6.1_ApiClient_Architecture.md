# Phase 6.1 — ApiClient Architecture
### Sub-Phase of: 06 Headless Client
### HTTP Wrapper Design, Typed Interfaces, and Error Handling

**Sub-Phase Status:** Not Started
**Depends On:** Phases 02–05 complete (all game APIs are stable and validated),
               Phase 1.3 (OpenAPI spec is available at `/api-json`)
**Blocks:** 6.2 (Auth/Token Lifecycle — builds on ApiClient),
            6.3 (Reference Scripts — all scripts use ApiClient)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] All game API endpoints (Phases 02–05) are implemented and pass their acceptance criteria
- [ ] The Swagger/OpenAPI JSON spec is accessible at `http://localhost:1020/api-json`
- [ ] The response envelope `{ ok, data, meta }` is uniformly applied to all endpoints
- [ ] RFC 7807 error format is uniformly applied to all error responses
- [ ] The `client/` directory exists in the repository (empty, from Phase 1.1)

---

## Scope

This sub-phase defines the `ApiClient` class design: its constructor, its method
signatures for every game endpoint, its automatic envelope unwrapping, its error
classification, and its retry behavior. No auth token management here — that is
6.2. No script logic here — that is 6.3.

---

## Project Structure

```
client/
├── src/
│   ├── api-client.ts       ← HTTP wrapper class (this sub-phase)
│   ├── auth.ts             ← Token lifecycle (Phase 6.2)
│   ├── config.ts           ← Environment variable loading
│   ├── types/
│   │   ├── api.ts          ← Typed response interfaces (this sub-phase)
│   │   └── errors.ts       ← ApiError, ServerError, NetworkError classes (this sub-phase)
│   ├── scripts/            ← Runnable automation scripts (Phase 6.3)
│   └── utils/
│       ├── sleep.ts        ← waitTicks, pollUntil (Phase 6.2)
│       └── display.ts      ← Terminal output helpers (Phase 6.3)
├── .env.example
├── package.json
└── tsconfig.json
```

---

## `config.ts` — Environment Variables

The client reads from a local `.env` file.

| Variable | Required | Default | Description |
|---|---|---|---|
| `SERVER_URL` | YES | — | Base URL of the API, e.g., `http://localhost:1020` |
| `USERNAME` | YES | — | Player username for login |
| `PASSWORD` | YES | — | Player password |
| `CITY_ID` | YES | — | UUID of the player's primary city |
| `LOG_LEVEL` | NO | `info` | `debug`, `info`, `warn`, `error` |

`.env.example` documents each variable with a description and example value.

---

## Error Classification

Three error classes are defined before the ApiClient, as the client throws them.

### `ApiError` — HTTP 4xx

Thrown when the server returns a client error (bad request, auth failure, etc.)

| Property | Type | Source |
|---|---|---|
| `status` | `number` | HTTP status code |
| `type` | `string` | RFC 7807 `type` URI |
| `title` | `string` | RFC 7807 `title` |
| `detail` | `string` | RFC 7807 `detail` |

### `ServerError` — HTTP 5xx

Thrown when the server returns an internal error.

| Property | Type |
|---|---|
| `status` | `number` |
| `message` | `string` |

### `NetworkError` — Connection failure

Thrown when the request could not be sent (DNS failure, connection refused,
timeout). This error type is considered **retryable**.

| Property | Type |
|---|---|
| `cause` | `Error` |
| `retryable` | `true` (always) |

---

## ApiClient Class Design

### Constructor

```
class ApiClient {
  constructor(
    baseUrl: string,
    tokenProvider: () => Promise<string | null>
  )
}
```

- `baseUrl`: The API server URL without trailing slash
- `tokenProvider`: An async function that returns the current access token, or
  `null` if not authenticated. The client calls this before every request.

**Why a `tokenProvider` callback instead of storing the token directly?**
The token can change at any time (refresh). A callback always returns the freshest
token without the client needing to know about the refresh logic.

### Core Private Method: `request<T>`

All public methods delegate to one private method:

```
private async request<T>(
  method  : 'GET' | 'POST' | 'DELETE' | 'PATCH',
  path    : string,
  body?   : object,
  headers?: Record<string, string>
): Promise<T>
```

**Logic:**
```
1. Get token from tokenProvider()
2. Build headers:
   - Content-Type: application/json
   - Authorization: Bearer <token> (if token is not null)
   - Any additional headers passed in
3. Call fetch(baseUrl + path, { method, headers, body: JSON.stringify(body) })
4. If fetch throws (network error) → throw new NetworkError(cause)
5. If response.status == 401 → throw new ApiError(401, ...)
6. If response.status >= 400 and < 500 → parse RFC 7807 body, throw ApiError
7. If response.status >= 500 → throw new ServerError(status, response.statusText)
8. Parse response JSON → extract envelope.data → return as T
```

**Envelope unwrapping:**
```
const envelope = await response.json()
// envelope shape: { ok: boolean, data: T, meta: { tick, ts } }
return envelope.data as T
```

The caller never sees the envelope. They receive only the `data` field.

---

## Typed Response Interfaces

These are derived from reading the Swagger spec at `/api-json`. They are NOT imported
from the NestJS server project. They are defined independently to validate the
separation of client from server.

### Core Types

```
ResourceSet = {
  food:  number  // human-readable (not fixed-point)
  wood:  number
  stone: number
  iron:  number
  gold:  number
}

QueueItem = {
  queueItemId:           string
  buildingType?:         string   // for build queue
  researchType?:         string   // for research queue
  targetLevel:           number
  ticksTotal:            number
  ticksRemaining:        number
  progressPct:           number
  estimatedCompletionAt: string   // ISO-8601
} | null

CityQueue = {
  build:    QueueItem
  research: QueueItem
}

CellDetail = {
  x:              number
  y:              number
  terrain:        string
  isBuildable:    boolean
  resourceBonus:  { type: string; pct: number } | null
  occupant:       { cityId: string; cityName: string; ownerUsername: string } | null
  barbarianCamp?: { level: number; garrison: Record<string, number>; loot: ResourceSet }
}

MarchDetail = {
  id:             string
  targetX:        number
  targetY:        number
  ticksRemaining: number
  ticksTotal:     number
  autoRetreat:    boolean
  phase:          'outgoing' | 'returning' | 'completed'
  units:          Record<string, number>
  loot:           ResourceSet
  battleId?:      string
}

BattleEvent = {
  actor:             string
  actorSide:         'attacker' | 'defender'
  phase:             'range' | 'melee'
  target:            string
  targetSide:        'attacker' | 'defender'
  rawDamage:         number
  mitigatedDamage:   number
  targetKilled:      number
  targetRemaining:   number
}

BattleRound = {
  roundNum:            number
  events:              BattleEvent[]
  casualtiesAttacker:  Record<string, number>
  casualtiesDefender:  Record<string, number>
}

BattleReport = {
  battleId:          string
  attackerUsername:  string
  defenderUsername:  string | null
  targetX:           number
  targetY:           number
  outcome:           'attacker_victory' | 'defender_victory' | 'draw' | 'retreat'
  roundsFought:      number
  loot:              ResourceSet
  rounds:            BattleRound[]
  totalCasualties: {
    attacker: Record<string, number>
    defender: Record<string, number>
  }
  resolvedAt: string
}
```

---

## Public Method Signatures

Every API endpoint maps to one public method. Methods return the typed `data`
object directly (envelope already unwrapped).

```
// Auth
login(username: string, password: string): Promise<{ accessToken, refreshToken }>
refresh(refreshToken: string): Promise<{ accessToken, refreshToken }>
logout(refreshToken: string): Promise<void>

// Players
getMe(): Promise<{ id, username, email, createdAt }>
getCities(): Promise<{ id, name, coordX, coordY, isCapital }[]>
getCity(cityId: string): Promise<{ id, name, coordX, coordY, isCapital }>
getResources(cityId: string): Promise<ResourceSet & { perTick: ResourceSet }>

// Queue
getQueue(cityId: string): Promise<CityQueue>
enqueueBuild(cityId: string, buildingTypeSlug: string): Promise<QueueItem>
cancelBuild(cityId: string, queueId: string): Promise<{ refunded: ResourceSet }>
enqueueResearch(cityId: string, researchTypeSlug: string): Promise<QueueItem>
cancelResearch(cityId: string, queueId: string): Promise<{ refunded: ResourceSet }>
getResearchLevels(): Promise<{ slug, label, level, maxLevel }[]>

// Map
getMapView(x1: number, y1: number, x2: number, y2: number): Promise<CellDetail[]>
getCell(x: number, y: number): Promise<CellDetail>
searchMap(cx: number, cy: number, terrain?: string): Promise<{ x, y }>

// Military
getArmy(cityId: string): Promise<Record<string, number>>
sendMarch(cityId: string, targetX: number, targetY: number, units: Record<string, number>, autoRetreat: boolean): Promise<MarchDetail>
getMarches(cityId: string): Promise<MarchDetail[]>
getMarch(marchId: string): Promise<MarchDetail>

// Battles
getBattle(battleId: string): Promise<BattleReport>
getCityBattles(cityId: string, params?: { page?, limit?, outcome? }): Promise<{ items: BattleReport[], total, page, limit }>
```

---

## Scripting/Headless Compatibility

The ApiClient is the foundation of all scripted interaction. Its design ensures
every script can be run headlessly.

**Headless contract:**
- No `readline` prompts — config comes entirely from environment variables
- No browser-required flows — `fetch` API only, no cookie jars
- Exit codes: `process.exit(0)` on success, `process.exit(1)` on fatal error
- Token refresh is transparent — scripts never see a 401 if the client is properly configured

**Confirming the client is functional (from a terminal):**
```bash
cd client/
cp .env.example .env && vi .env  # Fill in SERVER_URL, USERNAME, PASSWORD, CITY_ID
npm install
npx ts-node src/scripts/status.ts
# Should print a city dashboard without errors
```

**The ApiClient has no `any` types.** Every method's return type is explicitly defined.
This ensures that when the server API changes, TypeScript compilation catches the
mismatch in the client immediately — before runtime.

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `client/` is a standalone Node.js project with its own `package.json` and
   `tsconfig.json` (strict mode; no shared imports from the server project)

2. `ApiError`, `ServerError`, and `NetworkError` classes are defined with the
   properties listed above

3. `ApiClient.request<T>` correctly unwraps the `{ ok, data, meta }` envelope and
   returns only `data`

4. `ApiClient.request<T>` throws `ApiError` for all HTTP 4xx responses with correct
   `type`, `title`, and `detail` fields from the RFC 7807 body

5. All public methods listed above are defined (TypeScript compiles with `--noEmit`)

6. All typed interfaces in `types/api.ts` are defined and match the actual server
   response shapes (verified by calling the real server and checking TypeScript
   inferred types)

7. `npx tsc --noEmit` in the `client/` directory exits with code 0

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-6.1.md` documenting completion date, deviations, and verification command outputs.
- [ ] **Update MASTER_CONTEXT.md:** Record any architectural shifts or new global constants. Ensure the "Revision Notes" section is updated.
- [ ] **Environment Audit:** Ensure any new `.env` variables or config keys are added to `.env.example` with descriptions.
- [ ] **OpenAPI/Swagger Verification:** Run the API and confirm all new endpoints/DTOs are correctly annotated and visible in the Swagger UI.
- [ ] **Seed & Migration Integrity:** Verify that `make migrate` and `make seed` are idempotent and function correctly on a fresh database.
- [ ] **Generate Handover Summary:** Create a brief snippet (see template below) to be used when starting the next AI session.
- [ ] **Update this phase file:** Set `Sub-Phase Status` to `Complete` and check all boxes.

---

### Handover Summary Template (for next AI session)
> **Current State:** [Briefly describe what was just built]
> **Blockers Resolved:** [List any major bugs or architectural hurdles cleared]
> **New Context Keys:** [List new .env variables or Master Context entries to note]
> **Next Immediate Step:** [The very first action item for the next phase]

---

*6.1 complete → begin 6.2 (Auth and Token Lifecycle)*
