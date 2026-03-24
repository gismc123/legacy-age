# Phase 7.1 Completion Log — SPA Architecture & Project Setup

**Completed:** 2026-03-23
**Status:** Complete

---

## Verification Command Outputs

### `npm run build` (from `web/`)
```
vite v8.0.2 building client environment for production...
✓ 1795 modules transformed.
dist/index.html                   0.53 kB │ gzip:  0.33 kB
dist/assets/index-BsOTsx2N.css   15.21 kB │ gzip:  3.87 kB
dist/assets/index-CK81Gofb.js   301.00 kB │ gzip: 95.04 kB
✓ built in 350ms
```
Exit code: 0

### `npm run type-check` (from `web/`)
```
(no output — clean)
```
Exit code: 0

### `npm run lint` (from `web/`)
```
(no output — clean)
```
Exit code: 0

### NestJS `tsc --noEmit` (from project root)
```
(no output — clean)
```
Exit code: 0

---

## Files Created

### `web/` project scaffold
| File | Purpose |
|---|---|
| `web/package.json` | Pinned deps (no `^`/`~`) |
| `web/tsconfig.json` | Strict TS, `@/*` alias, `react-jsx` |
| `web/tsconfig.node.json` | Config for vite.config.ts / tailwind.config.ts |
| `web/vite.config.ts` | Vite 8, `@tailwindcss/vite`, proxy, alias |
| `web/tailwind.config.ts` | Tailwind v4 config stub (primary config in CSS) |
| `web/eslint.config.js` | ESLint 9 flat config with typescript-eslint |
| `web/index.html` | SPA entry point |
| `web/.env.development` | Dev env vars (VITE_SERVER_URL, VITE_APP_VERSION) |
| `web/src/index.css` | Tailwind v4 `@import`, `@theme` palette |
| `web/src/main.tsx` | React root + QueryClientProvider |
| `web/src/App.tsx` | BrowserRouter + all routes + AuthGuard |
| `web/src/types/api.ts` | API types (mirrors client/src/types/api.ts) |
| `web/src/lib/utils.ts` | `cn()`, `formatNumber()`, `formatResource()`, `relativeTime()` |
| `web/src/api/client.ts` | Fetch wrapper with token inject + 401 refresh |
| `web/src/store/auth.store.ts` | Zustand auth store (sessionStorage persisted) |
| `web/src/store/game.store.ts` | Zustand game store (city selection, socket status) |
| `web/src/components/layout/AuthGuard.tsx` | Auth guard redirect logic |
| `web/src/components/layout/AppLayout.tsx` | Persistent shell (Sidebar + TopBar + Outlet) |
| `web/src/components/layout/Sidebar.tsx` | Nav links + logout button |
| `web/src/components/layout/TopBar.tsx` | Resource bar stub + WebSocket status indicator |
| `web/src/pages/LoginPage.tsx` | Login form with redirect-back support |
| `web/src/pages/DashboardPage.tsx` | Placeholder |
| `web/src/pages/MapPage.tsx` | Placeholder |
| `web/src/pages/QueuePage.tsx` | Placeholder |
| `web/src/pages/ArmyPage.tsx` | Placeholder |
| `web/src/pages/BattlesPage.tsx` | Placeholder |
| `web/src/pages/BattleReportPage.tsx` | Placeholder (reads `:id` param) |

### Modified files
| File | Change |
|---|---|
| `src/main.ts` | Added production static serving + CORS for dev (`:5173`) |
| `tsconfig.json` | Added `"exclude": ["web"]` |
| `tsconfig.build.json` | Added `"web"` to exclude list |
| `.env.example` | Added `VITE_SERVER_URL`, `VITE_APP_VERSION`, updated `CORS_ORIGINS` |

---

## Deviations from Roadmap Spec

| Item | Spec | Actual | Reason |
|---|---|---|---|
| TypeScript version | (implied latest) | 5.9.3 | TS 6.0 not yet supported by typescript-eslint 8.x |
| ESLint version | (implied latest) | 9.39.4 | ESLint 10 not yet supported by eslint-plugin-react-hooks 7.x |
| Tailwind config | `tailwind.config.ts` used by plugin | File present but v4 uses CSS `@import`/`@theme` | Tailwind v4 moved to CSS-first config; file kept for IDE tooling |
| `postcss.config.js` | Listed as implied | Not created | Tailwind v4 uses `@tailwindcss/vite` — PostCSS not needed |

---

## Definition of Done Checklist

- [x] `npm run build` exits 0
- [x] `npm run type-check` exits 0
- [x] All 6 protected routes + login registered in router
- [x] AuthGuard redirects to `/login` when no access token
- [x] Vite dev server proxy configured for `/v1/*`, `/api*`, `/socket.io/*`
- [x] `npm run build` produces `dist/index.html` + `dist/assets/`
- [x] NestJS serves `web/dist/index.html` when `NODE_ENV=production`
- [x] SPA fallback wildcard registered for non-API paths

---

## Handover Summary

> **Current State:** Phase 7.1 complete. `web/` is a working Vite 8 + React 19 + TypeScript 5.9 + Tailwind 4 project. All routes registered, AuthGuard operational, layout shell in place. Build produces deterministic hashed assets. NestJS production static serving wired.
>
> **Blockers Resolved:** No unresolved blockers. Phase 7.2 (State Management and API Layer) and Phase 7.3 (Pages and Components) are unblocked.
>
> **New Context Keys:** `web/` directory is now a full npm project. TypeScript 5.9.3 used (not 6.x — tooling lag). Tailwind v4 uses CSS `@import "tailwindcss"` + `@theme {}` in `index.css`; no PostCSS config needed. `tsconfig.json` and `tsconfig.build.json` now exclude `web/`.
>
> **Next Immediate Step:** Phase 7.2 — wire TanStack Query hooks for all API domains, complete Zustand auth/refresh flow, and implement `useGameSocket` WebSocket hook.
