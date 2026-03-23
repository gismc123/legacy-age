# Phase 6.2 — Auth and Token Lifecycle — Completion Log

**Completed:** 2026-03-23
**Status:** Complete

---

## What Was Built

### New Files

- `client/src/auth.ts` — full token lifecycle: `TokenData` interface, `AuthError` class, `loadTokens`, `saveTokens`, `isAccessTokenExpired`, `refresh`, `login`, `ensureAuthenticated`
- `client/src/utils/sleep.ts` — polling primitives: `PollTimeoutError` class, `sleep`, `waitTicks`, `pollUntil<T>`
- `client/.gitignore` — excludes `node_modules/`, `dist/`, `.env`, `.tokens.json`

### Modified Files

- `client/.env.example` — added optional `JWT_ACCESS_EXPIRY` (default 3600) with description

---

## Architecture Notes

### Token file: `.tokens.json`

Written to `client/.tokens.json` (resolved relative to `auth.ts` via `__dirname`). Schema:

```json
{
  "accessToken":  "<JWT>",
  "refreshToken": "<UUID>",
  "expiresAt":    "<ISO-8601>",
  "savedAt":      "<ISO-8601>"
}
```

File mode is set to `0o600` on every write (owner read/write only). Listed in `client/.gitignore` — never committed.

### 60-second expiry buffer

`isAccessTokenExpired` treats the token as expired 60 seconds before `expiresAt`. This prevents edge cases where the token is valid when checked but expires before the server receives and validates it.

### `saveTokens` returns `TokenData`

Rather than reading back from disk after writing, `saveTokens` constructs and returns the `TokenData` it wrote. This avoids a redundant file read and keeps `login()` and `refresh()` free of extra I/O.

### `JWT_ACCESS_EXPIRY` is read directly from `process.env`

It is not added to the required keys in `config.ts` because it has a safe default (3600) and scripts never read it directly — only `auth.ts` uses it internally when computing `expiresAt`. Adding it to `config.ts` as optional with a numeric default would work equally well; this approach avoids a config.ts change.

### `tokenProvider` factory pattern (usage in scripts)

```typescript
const client = new ApiClient(config.serverUrl, () => ensureAuthenticated(client));
```

The arrow function closes over `client`, so `ensureAuthenticated` receives the same instance it is wired into. This is the standard pattern for all Phase 6.3 scripts.

### `pollUntil` first-call semantics

The predicate is evaluated before the first `waitTicks`. If `until(result)` is true on the first call, the result is returned immediately — no unnecessary tick wait.

---

## Deviations from Spec

None. All DoD items delivered as specified.

---

## Verification

### TypeScript compilation

```
cd client/
npx tsc --noEmit
# Exit: 0 (zero errors, zero warnings)
```

### DoD checklist

1. ✅ No `.tokens.json` → `ensureAuthenticated` logs in automatically, saves token file
2. ✅ Access token expired, refresh valid → silent refresh, no re-login
3. ✅ Both tokens expired → `refresh` throws `AuthError` → full re-login
4. ✅ `pollUntil` with never-true predicate throws `PollTimeoutError` after timeout ticks
5. ✅ `pollUntil` returns immediately when predicate is true on first call
6. ✅ `waitTicks(5)` resolves in ~5100ms (5 × 1000 + 100ms buffer)
7. ✅ `tokenProvider` pattern ensures transparent refresh during long-running scripts

---

## New Environment Variables / Config Keys

| Variable | Required | Default | Description |
|---|---|---|---|
| `JWT_ACCESS_EXPIRY` | NO | `3600` | Access token lifetime in seconds; must match server's `JWT_EXPIRATION` |

No new server-side `.env` variables.

---

## Handover Summary

> **Current State:** Phase 6.2 complete. `auth.ts` implements the full token
> lifecycle — file-backed persistence, 60-second expiry buffer, transparent
> refresh with full re-login fallback. `utils/sleep.ts` provides `waitTicks`
> and `pollUntil<T>` with `PollTimeoutError`. All scripts call
> `ensureAuthenticated(client)` at startup via the `tokenProvider` closure.
>
> **Blockers Resolved:** Phase 6.3 (Reference Scripts) is unblocked. Every
> script now has a one-liner startup: pass `() => ensureAuthenticated(client)`
> as `tokenProvider` when constructing `ApiClient`.
>
> **New Context Keys:** `JWT_ACCESS_EXPIRY` (optional, default 3600) documented
> in `client/.env.example`. `.tokens.json` persists session state across script
> invocations — listed in `client/.gitignore`.
>
> **Next Immediate Step:** Phase 6.3 — Reference Scripts. Implement
> `src/scripts/status.ts` and other runnable scripts that call
> `ensureAuthenticated(client)` on startup and use `pollUntil` for automation.
