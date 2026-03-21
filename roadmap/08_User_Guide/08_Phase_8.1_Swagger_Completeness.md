# Phase 8.1 — Swagger Completeness & OpenAPI Export
### Sub-Phase of: 08 User Guide
### Audit, Annotation Standards, and the Committed OpenAPI Spec

**Sub-Phase Status:** Not Started
**Depends On:** Phases 02–05 (all API endpoints implemented),
               Phase 1.3 (Swagger configured and exposed at `/api`)
**Blocks:** 8.2 (Player Guides — scripting guide references Swagger URLs),
            8.3 (Scripting Guide — documents the OpenAPI JSON for client generation)

---

## Prerequisite State

The following must be finalized before this sub-phase begins:

- [ ] All game endpoints from Phases 02–05 are implemented and return correct responses
- [ ] The Swagger UI is accessible at `http://localhost:1020/api`
- [ ] The OpenAPI JSON is accessible at `http://localhost:1020/api-json`
- [ ] All 9 tag groups appear in the Swagger UI (auth, players, cities, buildings,
      resources, map, queues, military, battles)

---

## Scope

This sub-phase ensures the Swagger spec is **complete, accurate, and committable**.
It covers the annotation audit checklist, the DTO annotation standards, the export
process, and the OpenAPI JSON maintenance contract.

---

## Annotation Standards

Every endpoint must have all of the following decorators. Missing any one of these
means the endpoint fails the audit.

### Endpoint-Level (Controller Method)

| Decorator | Required | Example |
|---|---|---|
| `@ApiTags('cities')` | YES | Groups endpoint under the correct tag |
| `@ApiOperation({ summary: '...' })` | YES | 10–20 word description of what the endpoint does |
| `@ApiOkResponse({ type: ResponseDto })` | YES (on GET) | Describes the success response body |
| `@ApiCreatedResponse({ type: ResponseDto })` | YES (on POST) | For 201 responses |
| `@ApiNoContentResponse()` | YES (on DELETE → 204) | For no-body responses |
| `@ApiBearerAuth()` | YES (if auth required) | Enables "Authorize" button for this endpoint |
| `@ApiUnauthorizedResponse()` | YES (if auth required) | Documents the 401 response |
| `@ApiBadRequestResponse()` | YES (if can return 400) | Documents the 400 response |
| `@ApiNotFoundResponse()` | if applicable | Documents the 404 response |
| `@ApiConflictResponse()` | if applicable | Documents the 409 response |

### DTO-Level (Request/Response Bodies)

Every field in every DTO must have `@ApiProperty` with:

| Property | Example |
|---|---|
| `description` | `"The unique identifier of the city"` |
| `example` | `"550e8400-e29b-41d4-a716-446655440000"` |
| `required` | `true` or `false` |
| `type` | explicit (never infer from reflection alone) |
| `nullable` | `true` if the field can be null |

---

## Audit Checklist

For each endpoint, verify all of the following before marking as audited:

**Endpoint:**
- [ ] Has `@ApiTags` matching the correct tag group
- [ ] Has `@ApiOperation.summary` that is accurate and specific
- [ ] All success response shapes are documented
- [ ] All error responses that the endpoint can return are documented
- [ ] `@ApiBearerAuth` is present if and only if auth is required

**Request DTO:**
- [ ] All fields have `@ApiProperty` with description, example, and required
- [ ] Validation decorators (`@IsUUID`, `@IsString`, etc.) are present and correct
- [ ] No `any` type is used

**Response DTO:**
- [ ] All fields have `@ApiProperty`
- [ ] Nullable fields are explicitly marked `nullable: true`
- [ ] The response type matches what the endpoint actually returns

---

## Endpoint Audit Table

| Tag | Endpoint | Audited |
|---|---|---|
| auth | POST /v1/auth/login | [ ] |
| auth | POST /v1/auth/refresh | [ ] |
| auth | POST /v1/auth/logout | [ ] |
| players | POST /v1/players | [ ] |
| players | GET /v1/players/me | [ ] |
| players | GET /v1/players/me/research | [ ] |
| cities | GET /v1/cities | [ ] |
| cities | GET /v1/cities/:id | [ ] |
| resources | GET /v1/cities/:id/resources | [ ] |
| buildings | GET /v1/cities/:id/buildings | [ ] |
| queues | GET /v1/cities/:id/queue | [ ] |
| queues | POST /v1/cities/:id/build | [ ] |
| queues | DELETE /v1/cities/:id/build/:qid | [ ] |
| queues | POST /v1/cities/:id/research | [ ] |
| queues | DELETE /v1/cities/:id/research/:qid | [ ] |
| queues | POST /v1/cities/:id/train | [ ] |
| map | GET /v1/map/view | [ ] |
| map | GET /v1/map/cell/:x/:y | [ ] |
| map | GET /v1/map/search | [ ] |
| military | GET /v1/cities/:id/army | [ ] |
| military | POST /v1/cities/:id/march | [ ] |
| military | GET /v1/cities/:id/marches | [ ] |
| military | GET /v1/marches/:id | [ ] |
| battles | GET /v1/battles/:id | [ ] |
| battles | GET /v1/cities/:id/battles | [ ] |
| battles | GET /v1/players/me/battles | [ ] |
| health | GET /health | [ ] |

**This table is complete when all checkboxes are filled.** Auditing is done by
opening the Swagger UI, clicking each endpoint, clicking "Try it out", and verifying
the response matches the documented schema.

---

## "Try it out" Validation

For the following representative endpoints, a human must execute "Try it out" in
the Swagger UI and verify the response:

1. `POST /v1/auth/login` — login with test credentials; verify JWT returned
2. `GET /v1/cities/:id/resources` — use logged-in token; verify resource balances
3. `POST /v1/cities/:id/build` — enqueue a farm upgrade; verify 201 response
4. `GET /v1/map/view?x1=0&y1=0&x2=9&y2=9` — verify 100 cells returned
5. `POST /v1/cities/:id/march` — send a march; verify march object returned

If any of these fail in Swagger "Try it out", the annotation or endpoint is incorrect
and must be fixed before Phase 8.1 can be marked complete.

---

## OpenAPI JSON Export and Commit

After the audit is complete:

1. Fetch the OpenAPI JSON from the running server:
   ```
   curl http://localhost:1020/api-json -o docs/openapi.json
   ```

2. Verify the JSON is valid: `jq . docs/openapi.json` exits with code 0

3. Commit the file to the repository: `git add docs/openapi.json && git commit -m "docs: export OpenAPI spec v1.0"`

4. Verify the committed file can be imported into:
   - Bruno (open Bruno app, import collection from `docs/openapi.json`)
   - Insomnia or any OpenAPI-compatible tool

**The `docs/openapi.json` file is updated every time an endpoint changes.** This is
documented in the maintenance contract below.

---

## OpenAPI Documentation Maintenance Contract

| Trigger | Required action |
|---|---|
| New endpoint added | Add all required decorators; re-export `docs/openapi.json` |
| Endpoint response shape changes | Update the response DTO annotations; re-export |
| Endpoint path or method changes | Update `@ApiOperation` summary; re-export |
| New error type added | Add `@ApiResponse` for the new error; re-export |
| `docs/openapi.json` is out of sync | Re-run the curl export and commit |

**Automated check:** Add a CI step that:
1. Starts the server
2. Fetches `/api-json`
3. Compares to `docs/openapi.json` with `diff`
4. Fails the CI if they differ (forces developers to keep the committed spec updated)

---

## Definition of Done

This sub-phase is complete when **all of the following are true:**

1. Every endpoint in the audit table above has all required decorators checked

2. The Swagger UI at `http://localhost:1020/api` shows all endpoints with accurate
   summaries, request schemas, and response schemas

3. The "Authorize" button in the Swagger UI accepts a JWT and all authenticated
   endpoints respond correctly when using "Try it out"

4. All 5 representative "Try it out" validations pass with correct responses

5. `docs/openapi.json` is committed and valid JSON (`jq .` succeeds)

6. `docs/openapi.json` can be imported into Bruno and produces a functional
   collection with all endpoint folders

---

---

## Completion Tasks

When all Definition of Done items are checked, perform the following before marking this sub-phase complete:

- [ ] **Create a completion log:** Add an entry to `roadmap/completion_logs/phase-8.1.md` documenting completion date, deviations, and verification command outputs.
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

*8.1 complete → begin 8.2 (Player Guides: installation.md and how-to-play.md)*
