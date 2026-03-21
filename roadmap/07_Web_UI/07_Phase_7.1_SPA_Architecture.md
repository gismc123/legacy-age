# Phase 7.1 — SPA Architecture & Project Setup
### Sub-Phase of: 07 Web UI
### Vite + React + TypeScript Stack, Route Structure, and Build Integration

**Sub-Phase Status:** Not Started
**Depends On:** Phase 06 (all APIs validated by reference client; same endpoints consumed)
**Blocks:** 7.2 (State and API Layer — requires project scaffold and dependencies installed),
            7.3 (Pages and Components — requires routes and layout defined)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] Phase 06 is complete: all game APIs are validated by the headless client
- [ ] The `web/` directory exists in the repository root (empty, from Phase 1.1)
- [ ] The NestJS API is serving the OpenAPI spec at `/api-json`
- [ ] Vite and Node.js 18+ are available on the developer machine

---

## Scope

This sub-phase covers the project setup, dependency selection, route structure,
layout component definition, and the production build pipeline. No page content or
business logic here — only the structural shell that later sub-phases fill in.

---

## Core Design Constraint

**The UI is not special.** It consumes the exact same REST API as the headless client.
No server-side rendering. No privileged endpoint. No backend-for-frontend layer.

This constraint is enforced architecturally:
- The `web/` project has no shared code with the `src/` (NestJS) project
- The `web/` project communicates only via HTTP to the API
- Every UI action maps to exactly one documented REST call (the mapping table is
  maintained as a document — see Phase 7.3)

---

## Dependency List

| Package | Purpose | Why not alternative |
|---|---|---|
| `react` + `react-dom` | UI framework | Largest ecosystem; component model maps cleanly to game entities |
| `react-router-dom` | Client-side routing | Standard; no SSR needed |
| `vite` | Build tool + dev server | Fast HMR; built-in TS support; simple config |
| `typescript` | Type safety | Strict mode; same language as server |
| `tailwindcss` | Utility CSS | Zero runtime cost; eliminates CSS file management |
| `@tanstack/react-query` | Server state management | Auto-refetch, cache invalidation, request dedup |
| `zustand` | Client state | Minimal boilerplate; subscription granularity |
| `socket.io-client` | WebSocket | Matches server-side Socket.IO (must be compatible version) |
| `@radix-ui/react-*` (via shadcn/ui) | Accessible UI primitives | Unstyled; works with Tailwind; ARIA-compliant |
| `lucide-react` | SVG icon set | Tree-shakeable; consistent design |

**All packages are pinned to exact versions in `package.json`.** No `^` or `~` ranges.
Reproducible builds are required.

---

## Route Structure

```
Router
├── /login          → LoginPage       (public — no auth guard)
├── / (redirect)    → /dashboard
└── (AppLayout)     → protected by AuthGuard
    ├── /dashboard  → DashboardPage
    ├── /map        → MapPage
    ├── /queue      → QueuePage
    ├── /army       → ArmyPage
    ├── /battles    → BattlesPage
    └── /battles/:id → BattleReportPage
```

### AuthGuard Logic

Wraps all routes except `/login`. On every render:

```
1. Read accessToken from auth store
2. IF accessToken is null OR token is expired:
     Redirect to /login with { state: { from: currentPath } }
3. ELSE: Render children
```

After login, redirect back to `state.from` if present, else to `/dashboard`.

### AppLayout Component

Persistent layout wrapping all protected pages:

```
AppLayout
├── Sidebar (fixed left)
│   ├── Game logo / title
│   ├── Navigation links (Dashboard, Map, Queue, Army, Battles)
│   └── Logout button
├── TopBar (fixed top, full width minus sidebar)
│   ├── City selector (if multi-city future)
│   ├── ResourceBar (persistent; updates every 5s)
│   └── WebSocket status indicator (green dot / reconnecting spinner)
└── <Outlet /> (page content)
```

---

## Directory Structure

```
web/
├── src/
│   ├── api/
│   │   ├── client.ts         ← fetch wrapper (mirrors headless client ApiClient)
│   │   └── hooks/            ← one TanStack Query hook per domain (Phase 7.2)
│   ├── store/
│   │   ├── auth.store.ts     ← Zustand auth store (Phase 7.2)
│   │   └── game.store.ts     ← Zustand game state (Phase 7.2)
│   ├── components/
│   │   ├── layout/           ← AppLayout, Sidebar, TopBar, ResourceBar
│   │   ├── ui/               ← shadcn/ui components (Button, Card, Dialog, etc.)
│   │   └── game/             ← Domain components (Phase 7.3)
│   ├── pages/                ← One file per route (Phase 7.3)
│   ├── hooks/
│   │   └── useGameSocket.ts  ← WebSocket hook (Phase 7.2)
│   ├── lib/
│   │   └── utils.ts          ← cn(), formatNumber(), etc.
│   ├── types/
│   │   └── api.ts            ← Same types as client/src/types/api.ts
│   ├── main.tsx              ← React entry point
│   └── App.tsx               ← Router setup
├── index.html
├── tailwind.config.ts
├── vite.config.ts
└── tsconfig.json
```

---

## Vite Configuration

### Dev Server Proxy

During development, the Vite dev server proxies API and WebSocket requests to the
NestJS server to avoid CORS issues:

```
/v1/*        → http://localhost:3000
/api*        → http://localhost:3000   (Swagger UI)
/socket.io/* → http://localhost:3000  (WebSocket)
```

This means the frontend dev server runs at `http://localhost:5173` and all API calls
go to `http://localhost:3000` internally.

### Environment Variables

| Variable | Development | Production |
|---|---|---|
| `VITE_SERVER_URL` | `http://localhost:1020` | Server URL (set at build time) |
| `VITE_APP_VERSION` | from `package.json` | same |

Vite only exposes variables prefixed `VITE_` to the browser bundle. All other
`.env` variables are build-time secrets that never reach the browser.

### Production Build Output

```
vite build
→ web/dist/
    ├── index.html           (SPA entry; served for all non-API routes)
    ├── assets/
    │   ├── index-[hash].js
    │   ├── index-[hash].css
    │   └── (chunk files)
```

---

## NestJS Static File Serving

The NestJS `main.ts` is configured to serve `web/dist/` as static files.

**Configuration (documented as logic, not code):**

```
1. If NODE_ENV === 'production':
   - Serve all files in web/dist/ at their path
   - For any request NOT matching /v1/*, /api*, /api-json*, /health:
       serve web/dist/index.html (SPA fallback for React Router)
   - Set Cache-Control: no-cache on index.html
   - Set Cache-Control: public, max-age=31536000, immutable on /assets/* (hashed filenames)

2. If NODE_ENV === 'development':
   - Do NOT serve static files (Vite dev server handles the frontend)
   - CORS is open to http://localhost:5173 (Vite dev server)
```

**Docker build integration:**

```
BUILD STAGE:
  1. npm --prefix web install
  2. npm --prefix web run build
  → web/dist/ is populated

COPY STAGE:
  COPY web/dist/ /app/web/dist/

RUNTIME:
  NestJS serves /app/web/dist/ as static files
```

---

## TypeScript Configuration

```
tsconfig.json settings:
  "strict": true
  "noImplicitAny": true
  "exactOptionalPropertyTypes": true
  "target": "ES2020"
  "module": "ESNext"
  "moduleResolution": "bundler"
  "jsx": "react-jsx"
  "paths": {
    "@/*": ["./src/*"]    // Import alias: import { Button } from '@/components/ui/Button'
  }
```

---

## Scripting/Headless Compatibility

The UI has no scripting interaction — it is consumed by human users in browsers.
However, the UI project itself must support headless build processes.

**CI/CD build verification (headless):**
```bash
cd web/
npm install
npm run build      # Must exit 0
npm run type-check # npx tsc --noEmit — must exit 0
npm run lint       # eslint src/ — must exit 0
```

**The production build must be deterministic.** Two builds from the same git commit
must produce identical `assets/` file hashes. Vite achieves this through deterministic
chunk hashing. No random seeds in the build pipeline.

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. `web/` contains a valid Vite + React + TypeScript project that compiles with
   `npm run build` and exits code 0

2. `npx tsc --noEmit` exits code 0 in `web/`

3. All 6 routes are registered in the React Router configuration; navigating to each
   route in the browser renders either the page content or a placeholder component
   (not a blank screen or 404)

4. The AuthGuard redirects to `/login` when no access token is in the auth store

5. The Vite dev server proxy routes `/v1/*` requests to the running NestJS server
   (verified: `fetch('/v1/health')` from the browser returns the health check JSON)

6. `npm run build` produces `web/dist/` with `index.html` and `assets/` directory

7. The NestJS server serves `web/dist/index.html` when `NODE_ENV=production` and
   a browser navigates to `http://localhost:1020` (non-API path)

8. Hard-refreshing on `/dashboard` serves `index.html` (SPA fallback is active)

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-7.1.md` documenting completion date, deviations, and verification command outputs.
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

*7.1 complete → begin 7.2 (State Management and API Layer)*
