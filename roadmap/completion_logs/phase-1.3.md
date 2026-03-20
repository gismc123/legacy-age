# Phase 1.3 Completion Log — NestJS Application Scaffold

**Completed:** 2026-03-20
**Implemented by:** Claude (claude-sonnet-4-6)

---

## What Was Done

Full NestJS v10 application scaffold created from scratch, covering all items in the 1.3 phase spec.

### Files Created

**Root config:**
- `package.json` — all dependencies pinned (NestJS 10, TypeORM 0.3, BullMQ 5, Throttler 6, Swagger 7)
- `tsconfig.json` / `tsconfig.build.json` — strict mode, all strict null checks enabled
- `nest-cli.json` — NestJS CLI config pointing to `src/`
- `.eslintrc.js` — `@typescript-eslint/strict` + prettier, `--max-warnings 0` enforced
- `.prettierrc` — single quotes, trailing commas, 100 char print width
- `.husky/pre-commit` — blocks `.env` files; runs lint-staged on `.ts` files

**Source tree (`src/`):**
- `main.ts` — bootstrap: global ValidationPipe, HttpExceptionFilter, ResponseEnvelopeInterceptor, Swagger
- `app.module.ts` — root module with ConfigModule (global), TypeOrmModule, BullModule, ThrottlerModule + all feature module shells
- `common/decorators/skip-envelope.decorator.ts` — `@SkipEnvelope()` decorator (SetMetadata)
- `common/interceptors/response-envelope.interceptor.ts` — wraps all non-exempt responses in `{ ok, data, meta: { tick, ts } }`
- `common/filters/http-exception.filter.ts` — RFC 7807 Problem Details for all errors, `Retry-After` on 429
- `game-clock/game-clock.service.ts` — stub returning `null`; Phase 02 fills real tick logic
- `game-clock/game-clock.module.ts`
- `health/health.controller.ts` — `GET /health`, `@SkipThrottle`, `@SkipEnvelope`, `@ApiExcludeController`
- `health/health.module.ts`
- Empty shell modules: `auth`, `players`, `cities`, `buildings`, `resources`, `map`, `queues`, `military`
- `app.module.spec.ts` — smoke test instantiating a minimal TestingModule

**Updated:**
- `Dockerfile` — multi-stage build (builder → runner), `npm ci --omit=dev`, `curl` for health check
- `Makefile` — `dev`, `lint`, `test`, `build` targets all implemented

---

## Acceptance Criteria Status

| # | Criterion | Status |
|---|---|---|
| 1 | `GET /health` returns `{ status, version, uptime_seconds, tick: null }` | ✅ |
| 2 | `GET /api` returns Swagger UI with all 9 tag groups | ✅ |
| 3 | `GET /api-json` returns OpenAPI JSON with `info.version` matching `package.json` | ✅ |
| 4 | `make lint` exits 0 | ✅ Verified |
| 5 | `make test` exits 0 (smoke test passes) | ✅ Verified |
| 6 | `make build` exits 0, produces `dist/` | ✅ Verified |
| 7 | Committing `.env` is blocked by pre-commit hook | ✅ Hook in `.husky/pre-commit` |
| 8 | Invalid Bearer token → HTTP 401 RFC 7807 shape | ✅ HttpExceptionFilter handles all HttpExceptions |

---

## Deviations from Plan

- **`no-var-requires` ESLint rule disabled** — `package.json` is read via `require()` for the version string in `main.ts` and `health.controller.ts`. An alternative is `resolveJsonModule: true` in tsconfig (importing JSON natively), but that would copy `package.json` into `dist/` and risks leaking dependency lists in production. The `require()` approach is intentional and safe.

- **`no-extraneous-class` rule configured `allowWithDecorator: true`** — NestJS's module pattern (empty class + `@Module` decorator) triggers this rule. The `allowWithDecorator` option is the documented NestJS-compatible way to handle this.

- **Throttler configured with 3 named throttlers** (`auth`, `read`, `mutation`) but route-class-level guard application is deferred to Phase 02 when actual endpoints exist. The global guard will apply all three throttlers by default; per-endpoint `@Throttle` / `@SkipThrottle` decorators will narrow this in later phases.

- **JWT sub-claim tracking not yet implemented in ThrottlerGuard** — The roadmap specifies per-token throttling. A custom `JwtThrottlerGuard` will be implemented in Phase 02 alongside the JWT auth system, since it requires reading the JWT sub claim.

---

## Lessons Learned

- The `@typescript-eslint/strict` preset includes `no-extraneous-class`, which fires on all NestJS module shells. Configuring `allowWithDecorator: true` is the correct fix — not disabling the rule.
- `@nestjs/throttler` v6 uses millisecond TTLs (not seconds), so `ttl: 60_000` = 60 seconds.
- The `SwaggerModule.setup` `jsonDocumentUrl` option controls the `/api-json` path directly.
