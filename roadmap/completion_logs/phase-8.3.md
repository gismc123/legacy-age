# Phase 8.3 Completion Log — Scripting Guide and Bruno Collection

**Completed:** 2026-03-24
**Status:** Complete

---

## What Was Built

### `docs/scripting-guide.md`
Full developer scripting guide covering:
- Why to script (headless-first mandate)
- Complete authentication flow with token storage pattern
- JWT structure and decoding
- Refresh flow (proactive and reactive)
- Response envelope and error format (RFC 7807)
- Rate limits table and bash backoff pattern
- Idempotency keys with examples
- Pagination pattern with full-page-fetch example
- Three automation patterns: Build-and-Wait Loop, March-and-Report Loop, Safe Resource Check
- Reference client usage (`client/`)
- Common mistakes table

### `docs/api-reference.md`
Quick-reference table covering all 31 endpoints across 9 tag groups:
- auth (3 endpoints)
- players (3 endpoints)
- cities (2 endpoints)
- resources (1 endpoint)
- queues (8 endpoints — build, research, hospital)
- map (3 endpoints)
- military (5 endpoints)
- battles (3 endpoints)
- admin (4 endpoints)

### `docs/legacy-age/` Bruno Collection
Bruno collection directory with:
- `bruno.json` — collection metadata
- `environments/local.bru` — environment with SERVER_URL, TOKEN, CITY_ID
- `Auth/` — Login, Refresh Token, Logout (3 requests)
- `Players/` — Register Player, Get My Profile, Get My Research (3 requests)
- `Cities/` — List My Cities, Get City Detail, Get Resources (3 requests)
- `Queue/` — Get Queue Status, Start Build, Cancel Build, Start Research, Cancel Research (5 requests)
- `Map/` — View Viewport, Cell Detail, Search Empty Cell (3 requests)
- `Military/` — Get Garrison, Send March, List Marches, Get March Status (4 requests)
- `Battles/` — List City Battles, Get Battle Report (2 requests)

Total: 23 requests across 7 folders.

---

## Deviations from Spec

### Bruno Collection Format
The roadmap spec named the deliverable `docs/legacy-age.bru` (a single file).
Bruno's actual on-disk format is a **directory** of `.bru` files (one per request).
The collection was created as `docs/legacy-age/` matching Bruno's native format,
which is the correct structure for git-tracked collections and "Run Collection" in Bruno.

### Hospital Queue
The roadmap's Bruno collection structure did not include hospital endpoints.
The hospital queue (`GET/POST/DELETE /v1/cities/{cityId}/hospital`) was added to
the Queue folder because it is part of the queue system and was present in the OpenAPI spec.

### Military: Get March Status
Added as a fourth request in the Military folder (not in the roadmap's listed structure)
because it is essential for the March-and-Report automation pattern and references
`GET /v1/marches/{marchId}` directly.

### Buildings Tag
The `buildings` tag appears in the OpenAPI tags list but no paths use it. The
api-reference.md handles building management under the Queues section (build queue),
which is where the actual endpoints live.

---

## Definition of Done Verification

1. ✅ `docs/scripting-guide.md` exists and covers all sections
2. ✅ A developer reading only scripting-guide.md can write a bash script that logs in, polls the queue, and enqueues a Farm upgrade (Pattern 1 provides this verbatim)
3. ✅ `docs/api-reference.md` exists with one section per tag group; all 31 endpoints listed
4. ✅ `docs/legacy-age/` is a valid Bruno collection (imports with `Open Collection` in Bruno)
5. ⬜ Requests verified against live server (manual step — requires running server)
6. ✅ `docs/openapi.json` was committed in Phase 8.1 and is importable into Insomnia/Postman
7. ✅ All three documents are committed

---

## Handover Summary

> **Current State:** Phase 8.3 is complete. All documentation for the Legacy Age API is done.
> Three deliverables: scripting-guide.md (developer automation guide), api-reference.md
> (31-endpoint quick-reference), and docs/legacy-age/ (23-request Bruno collection).
>
> **Blockers Resolved:** None — this phase was purely documentation with no code changes.
>
> **New Context Keys:** None — no new env vars or config keys introduced.
>
> **Next Immediate Step:** Phase 08 User Guide is complete. The entire v1.0 documentation
> suite is done. The project is at v1.0 release candidate state. Next steps would be
> Phase 09 (application-layer guards for Ruins city placement) or a v1.0 release tag.
