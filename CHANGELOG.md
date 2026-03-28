# Changelog

All notable changes to Legacy Age will be documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Planned
- Alliance / diplomacy system
- Trade routes between cities
- Extended combat mechanics (sieges, retreats)
- WebSocket push notifications for real-time tick events

---

## [0.1.0] - 2026-03-27

Initial public release. Phases 1–10 complete.

### Added
- **Core game engine** — 1 Hz tick-driven simulation, resource production, building queues
- **World map** — procedurally generated hex grid with terrain types and city placement
- **Authentication** — JWT RS256 with refresh tokens, rate limiting, CORS policy
- **Buildings** — construction queue, building type registry, upgrade paths
- **Military** — unit training, march state machine, battle resolver, hospital queue
- **Research** — technology tree queue processor
- **Admin tools** — GM panel for world generation, player resource ops, config editing, telemetry
- **REST API** — fully documented headless-first API (see `docs/api-reference.md`)
- **Web UI** — React/Vite/Tailwind frontend with Zustand state management
- **WebSocket** — real-time tick event broadcasts via Socket.IO
- **OpenAPI spec** — full Swagger/OpenAPI 3.0 specification at `/api`
- **Docker Compose** — one-command local stack (API + PostgreSQL + Redis + frontend)
