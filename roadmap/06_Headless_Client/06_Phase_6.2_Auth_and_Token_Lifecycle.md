# Phase 6.2 — Auth and Token Lifecycle
### Sub-Phase of: 06 Headless Client
### Login, Refresh, Token File Persistence, and Polling Utilities

**Sub-Phase Status:** Not Started
**Depends On:** 6.1 (ApiClient class with `login()` and `refresh()` methods)
**Blocks:** 6.3 (Reference Scripts — all scripts call `ensureAuthenticated()` on startup)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] `ApiClient.login()` and `ApiClient.refresh()` methods are implemented (6.1)
- [ ] The server's token refresh endpoint returns new tokens without invalidating
      the access token's remaining TTL prematurely
- [ ] `config.ts` loads `USERNAME`, `PASSWORD`, and `SERVER_URL` from environment
- [ ] The `client/src/` directory structure is established (6.1)

---

## Scope

This sub-phase covers the complete token management system (`auth.ts`) and the core
polling utilities (`utils/sleep.ts`) that all scripts depend on. No script logic
here — only the primitives that scripts build upon.

---

## Token File Format

Tokens are persisted to a local file named `.tokens.json` in the `client/` directory.

**File schema:**
```json
{
  "accessToken":  "<JWT string>",
  "refreshToken": "<UUID string>",
  "expiresAt":    "<ISO-8601 — access token expiry>",
  "savedAt":      "<ISO-8601 — when this file was written>"
}
```

**File location:** `<client_project_root>/.tokens.json`
- The file is listed in `.gitignore` — never committed
- Permissions should be `600` (owner read/write only) — document in README

**Why not store tokens in memory only?**
Scripts run as one-shot processes (cron jobs). Each invocation starts a fresh process
with no memory of previous runs. The token file is the session persistence mechanism
across invocations — analogous to `~/.ssh/known_hosts` or `~/.aws/credentials`.

---

## `auth.ts` — Function Specifications

### `loadTokens(): TokenData | null`

```
1. Read .tokens.json from disk
2. If file does not exist → return null
3. Parse JSON → return TokenData object
4. If JSON is malformed → return null (treat as no tokens)
```

No network calls. Purely synchronous file I/O.

### `saveTokens(accessToken: string, refreshToken: string): void`

```
1. Compute expiresAt = now() + JWT_ACCESS_EXPIRY seconds
   (read JWT_ACCESS_EXPIRY from config, default 3600 = 1 hour)
2. Write TokenData to .tokens.json (overwrite)
3. Set file permissions to 600 (owner read/write)
```

### `isAccessTokenExpired(tokens: TokenData): boolean`

```
1. Parse tokens.expiresAt as a Date
2. Return: Date.now() >= expiresAt.getTime() - 60000
   (60-second buffer: treat token as expired 60 seconds before actual expiry)
```

The 60-second buffer prevents edge cases where the token expires between when we
check it and when the server receives and validates it.

### `refresh(client: ApiClient, tokens: TokenData): Promise<TokenData>`

```
1. Call client.refresh(tokens.refreshToken)
2. If refresh succeeds → saveTokens(new access, new refresh) → return new TokenData
3. If refresh fails with ApiError(401) → throw AuthError("Refresh token expired — re-login required")
4. If refresh fails with NetworkError → throw (caller decides whether to retry)
```

### `login(client: ApiClient): Promise<TokenData>`

```
1. Read USERNAME and PASSWORD from config
2. Call client.login(USERNAME, PASSWORD)
3. saveTokens(accessToken, refreshToken)
4. return TokenData
```

### `ensureAuthenticated(client: ApiClient): Promise<string>`

This is the function every script calls at startup. It returns the current valid
access token, refreshing or logging in as needed.

```
FUNCTION ensureAuthenticated(client):

  tokens = loadTokens()

  IF tokens is null:
    // No token file — fresh login
    tokens = await login(client)
    return tokens.accessToken

  IF isAccessTokenExpired(tokens):
    // Access token expired — try refresh
    TRY:
      tokens = await refresh(client, tokens)
      return tokens.accessToken
    CATCH AuthError:
      // Refresh token also expired — full re-login
      tokens = await login(client)
      return tokens.accessToken

  RETURN tokens.accessToken  // Token is still valid
```

**The `tokenProvider` callback for ApiClient:**

```
const tokenProvider = () => ensureAuthenticated(client)
```

This is passed to the `ApiClient` constructor, so the client automatically calls
`ensureAuthenticated()` before every request, transparently refreshing the token
when needed.

---

## `utils/sleep.ts` — Polling Primitives

### `sleep(ms: number): Promise<void>`

Simple `setTimeout` wrapped in a promise. Used internally only — scripts use
`waitTicks`.

### `waitTicks(n: number): Promise<void>`

```
sleep(n × TICK_INTERVAL_MS + TICK_JITTER_BUFFER_MS)
```

Where:
- `TICK_INTERVAL_MS = 1000` (1 second per tick)
- `TICK_JITTER_BUFFER_MS = 100` (100ms safety buffer for tick timing variance)

**Why the jitter buffer?**
The server tick fires at approximately 1 Hz, but not exactly. Network latency and
process scheduling introduce variance. A script that waits exactly `N × 1000ms`
may query the server just before the Nth tick commits. The 100ms buffer ensures
the tick has committed before the script queries.

### `pollUntil<T>(options): Promise<T>`

The primary automation primitive. Repeatedly calls a function until a predicate is
satisfied or a timeout is reached.

```
FUNCTION pollUntil<T>({
  fn         : () => Promise<T>,
  until      : (result: T) => boolean,
  every      : number,              // ticks between polls
  timeout    : number,              // max ticks to wait (total)
  onPoll?    : (result: T) => void  // optional callback for logging progress
}): Promise<T>
```

**Logic:**
```
elapsed = 0
WHILE elapsed < timeout:
  result = await fn()
  IF until(result) == true: RETURN result
  IF onPoll is defined: onPoll(result)
  await waitTicks(every)
  elapsed += every

THROW PollTimeoutError("Condition not met after {timeout} ticks")
```

**PollTimeoutError** is a named error class so scripts can catch it specifically
and decide whether to retry with a longer timeout or abort.

**Example usage (from Phase 6.3 scripts):**
```typescript
const queue = await pollUntil({
  fn:      () => client.getQueue(CITY_ID),
  until:   (q) => q.build === null,
  every:   5,        // poll every 5 ticks (5 seconds)
  timeout: 1000,     // give up after 1000 ticks (16.7 minutes)
  onPoll:  (q) => console.log(`Build progress: ${q.build?.progressPct ?? 0}%`)
})
```

---

## Scripting/Headless Compatibility

The entire auth system is designed for headless operation.

**First-time setup flow (non-interactive):**
```bash
# Set credentials in environment (or .env file)
export USERNAME=player1
export PASSWORD=mysecretpassword
export SERVER_URL=http://localhost:1020
export CITY_ID=uuid...

# Run any script — it will login automatically on first run
npx ts-node src/scripts/status.ts
# Output: [AUTH] No token file found — logging in as player1
# Output: [AUTH] Login successful — token expires in 3600s
# Output: ... city dashboard ...
```

**Subsequent runs (token exists and valid):**
```bash
npx ts-node src/scripts/status.ts
# Output (no AUTH lines) — token is reused silently
# Output: ... city dashboard ...
```

**Mid-session token expiry (handled transparently):**
```bash
# If the 1-hour access token expires while a long script is running:
# ApiClient calls tokenProvider() before next request
# tokenProvider() detects expired token → calls refresh()
# refresh() gets new tokens → saveTokens() → returns new access token
# ApiClient retries the request with new token
# Script continues uninterrupted — no 401 seen by script
```

**Detecting auth failure in a script:**
```typescript
try {
  await client.getResources(CITY_ID)
} catch (err) {
  if (err instanceof ApiError && err.status === 401) {
    console.error("Auth failed — token may be revoked. Delete .tokens.json and re-run.")
    process.exit(1)
  }
  throw err  // Rethrow unexpected errors
}
```

**Confirming token lifecycle behavior from CLI:**
```bash
# Force token expiry by deleting token file
rm .tokens.json

# Next script run auto-logs in
npx ts-node src/scripts/status.ts

# Verify token file was created
cat .tokens.json | jq '{ expiresAt, savedAt }'
```

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `ensureAuthenticated()` is called at the start of a script when no `.tokens.json`
   exists — it logs in automatically (using config credentials) and saves the token file

2. `ensureAuthenticated()` called when the access token is expired (but refresh token
   is valid) — it silently refreshes without re-login

3. `ensureAuthenticated()` called when both tokens are expired — it performs a full
   re-login, overwrites the token file, and continues

4. `pollUntil()` with a condition that is never met throws `PollTimeoutError` after
   the specified timeout

5. `pollUntil()` returns the result immediately if the predicate is already true on
   the first call (no unnecessary waiting)

6. `waitTicks(5)` resolves in approximately 5100ms (5 × 1000 + 100ms buffer)
   — verified with `Date.now()` before and after the call

7. A long-running script (longer than 1 hour) that uses `tokenProvider` from 6.1
   never crashes with a 401 error — token refresh is automatic and transparent

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-6.2.md` documenting completion date, deviations, and verification command outputs.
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

*6.2 complete → begin 6.3 (Reference Scripts)*
