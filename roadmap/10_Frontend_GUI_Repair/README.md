# Phase 10 — Frontend GUI Repair
### Full Assessment and Remediation of Frontend API Coverage Gaps

**Phase Status:** Phases 10.1–10.9 Complete (10.10 Smoke Tests pending)
**Preceded By:** Phase 9 (Admin Tools)
**Assessment Date:** 2026-03-26

---

## Executive Summary

A full audit of the frontend codebase (`web/src/`) against the backend API revealed
that the backend is complete and all endpoints function correctly, but the frontend GUI
has three critical broken API URL paths, five missing feature UIs, and several dead
code / display gaps. Players experience a broken map, a non-functional Settings page,
no way to train units or heal wounded troops, and key game state (current tick, hospital,
march details) that is invisible.

---

## Root Cause Summary

| Category | Count | Severity |
|---|---|---|
| Wrong API URL paths (silent 404s) | 3 | Critical |
| Missing feature UIs (backend exists, no frontend) | 5 | High |
| Dead/unused store state | 3 | Low |
| UX display gaps (data fetched but not shown) | 4 | Medium |

---

## Critical Bugs

| Bug | Location | Effect |
|---|---|---|
| `getMe` calls `/v1/me` instead of `/v1/players/me` | `web/src/api/client.ts` | Settings page always shows `…` placeholders |
| `getMapView` calls `/v1/map?…` instead of `/v1/map/view?…` | `web/src/api/client.ts` | Map canvas is always empty (solid dark background) |
| `getCell` calls `/v1/map/X/Y` instead of `/v1/map/cell/X/Y` | `web/src/api/client.ts` | Map cell inspector and Army march form cell lookup always 404 |

---

## Missing Feature UIs

| Feature | Backend Endpoints | Status |
|---|---|---|
| Unit Training | `POST /v1/cities/:id/train` | No frontend exists |
| Hospital / Healing | `GET\|POST\|DELETE /v1/cities/:id/hospital` | No frontend exists |
| Research Cancel | `DELETE /v1/cities/:id/research/:queueId` | Backend exists, no cancel button in UI |
| Server-side Logout | `POST /v1/auth/logout` | Never called; refresh token not revoked |
| March Detail | `GET /v1/marches/:marchId` | March rows not clickable, no detail panel |
| Player-wide Battle History | `GET /v1/players/me/battles` | Only city-scoped battles shown |
| Map Search | `GET /v1/map/search?cx&cy&terrain` | No UI uses this endpoint |

---

## Sub-Phase Plan

| Phase | Title | Priority | Depends On | Status |
|---|---|---|---|---|
| 10.1 | API URL Fixes | **Critical** | None | ✅ Complete |
| 10.2 | Auth & Session Completeness | High | 10.1 | ✅ Complete |
| 10.3 | Unit Training UI | High | 10.1, 10.2 | ✅ Complete |
| 10.4 | Hospital UI | High | 10.3 | ✅ Complete |
| 10.5 | Queue Page Completeness | Medium | 10.3 | ✅ Complete |
| 10.6 | Map Page Fixes | Medium | 10.1 | ✅ Complete |
| 10.7 | Dashboard & Game State Display | Medium | 10.1 | ✅ Complete |
| 10.8 | March Detail & Battle History | Low | 10.6, 10.7 | ✅ Complete |
| 10.9 | Store Cleanup & Dead Code | Low | 10.7, 10.8 | ✅ Complete |
| 10.10 | Smoke Tests & Final Polish | — | 10.1–10.9 | Pending |

---

## Files in This Folder

- `10_Phase_10.1_API_URL_Fixes.md`
- `10_Phase_10.2_Auth_Session_Completeness.md`
- `10_Phase_10.3_Unit_Training_UI.md`
- `10_Phase_10.4_Hospital_UI.md`
- `10_Phase_10.5_Queue_Page_Completeness.md`
- `10_Phase_10.6_Map_Page_Fixes.md`
- `10_Phase_10.7_Dashboard_Game_State_Display.md`
- `10_Phase_10.8_March_Detail_and_Battle_History.md`
- `10_Phase_10.9_Store_Cleanup.md`
- `10_Phase_10.10_Smoke_Tests_and_Polish.md`

---

## Recommended Start

**Begin with Phase 10.1.** It fixes the three critical URL bugs and immediately restores
the Settings page and map canvas. Each fix is a one-line change in a single file
(`web/src/api/client.ts`). The return on investment is extremely high — three lines
of code unlock two completely broken pages.
