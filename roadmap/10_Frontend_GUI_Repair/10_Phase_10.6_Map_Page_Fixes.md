# Phase 10.6 — Map Page Fixes
### Sub-Phase of: 10 Frontend GUI Repair
### Verify Map Renders After URL Fix and Complete Remaining Map Interactions

**Sub-Phase Status:** Complete
**Depends On:** Phase 10.1 (the `getMapView` and `getCell` URL bugs must be fixed first)
**Blocks:** Nothing — standalone UI improvement

---

## Prerequisite State

- [x] Phase 10.1 complete — `getMapView` calls `/map/view?…` and `getCell` calls `/map/cell/X/Y`
- [x] Map page canvas is confirmed to be rendering terrain data (not a solid dark background)
- [x] The browser DevTools Network tab shows `GET /v1/map/view?x1=…` returning a 200 with terrain cells

---

## Scope

Phase 10.1 fixes the URL paths, which should make the map canvas functional. This phase
verifies the map renders correctly and addresses the remaining gaps in map interactions:

1. **Viewport bounds** — Verify the canvas renders the correct portion of the world and
   panning/zooming works without hitting edge conditions.
2. **Cell inspector completeness** — After the URL fix, the click-to-inspect tooltip loads
   cell data. This phase ensures the inspector displays all useful fields from the backend
   response: terrain type, occupant (city name + owner), coordinates, and buildability.
3. **March form "Look Up Cell" flow** — After the URL fix, verify the ArmyPage cell
   lookup works end-to-end and properly populates the march target form fields.
4. **Map search integration** — The backend exposes `GET /v1/map/search?cx=&cy=&terrain=`
   ("find nearest empty buildable cell of terrain type") which has no frontend. Add a
   basic "Find Cell" widget to the map page.
5. **Empty/error state** — When the map data fetch fails or returns empty, show a
   meaningful message instead of a blank canvas.

---

## Issue 1 — Viewport Rendering Verification

After Phase 10.1's URL fix, navigate to `/map` and confirm:

```
- Canvas renders colored terrain tiles (plains=tan, forest=green, hills=brown, etc.)
- The default viewport centers on the player's city (or a sensible default coordinate)
- Panning by dragging moves the view correctly
- Zooming in/out re-requests cells for the new viewport bounds
- The viewport query parameters (x1, y1, x2, y2) in the network tab reflect the
  current visible canvas area, not hardcoded values
```

If the default viewport coordinates are hardcoded to a fixed position rather than
centering on the player's city, fix the initial viewport calculation:

```
1. Read cityId from authStore
2. GET /v1/cities/:id — get the city's (x, y) coordinates
3. Set initial viewport centered on those coordinates
```

---

## Issue 2 — Cell Inspector Completeness

After Phase 10.1, clicking a tile should load and show cell data. Verify the inspector
panel shows:

| Field | Source | Display |
|---|---|---|
| Coordinates | `cell.x`, `cell.y` | "(42, 17)" |
| Terrain type | `cell.terrain` | "Forest" with terrain icon |
| Terrain bonus | derived from terrain | "+20% Wood production" |
| Buildable | `cell.isBuildable` | "Buildable" / "Not buildable" badge |
| Occupant | `cell.occupant` | "Empty" or "<CityName> (owned by <username>)" |

If any of these fields are missing from the current inspector UI, add them. The backend
returns all of these fields in the `GET /v1/map/cell/:x/:y` response.

---

## Issue 3 — March Form "Look Up Cell" Integration

On `ArmyPage`, the Send March form contains a coordinate input and a "Look Up Cell"
button. After Phase 10.1's `getCell` fix, verify:

```
1. Enter coordinates (e.g. "100,200" or separate X/Y fields)
2. Click "Look Up Cell"
3. GET /v1/map/cell/100/200 is called (Network tab)
4. Cell info appears: terrain, occupant, distance from your city
5. If occupant is an enemy city, the march target is pre-filled
6. If cell is a lake or not buildable, show a warning: "Cannot march to this terrain"
```

Fix any remaining issues in the form field wiring after the URL fix.

---

## Issue 4 — Map Search Widget ("Find Nearest Cell")

The backend `GET /v1/map/search?cx=&cy=&terrain=` finds the nearest empty, buildable
cell of a given terrain type to a given coordinate. This is useful for players scouting
expansion locations.

### Add "Find Cell" panel to MapPage

```
Collapsible sidebar panel on the MapPage:
  Header: "Find Cell"
  Inputs:
    - Terrain type dropdown (Plains / Forest / Hills / Mountains / Fertile)
    - Center X, Center Y coordinates (defaults to player's city position)
  "Search" button
  Results:
    - Shows nearest matching cell: coordinates, distance, terrain icon
    - "Jump to" button that centers the viewport on the found cell
    - If no empty cell of that type exists: "No empty <terrain> cells found"
```

### API Client Method

```typescript
searchMap(params: { cx: number; cy: number; terrain: string }) {
  const qs = new URLSearchParams({
    cx: String(params.cx),
    cy: String(params.cy),
    terrain: params.terrain,
  });
  return this.get<MapSearchResult>(`/map/search?${qs}`);
}
```

---

## Issue 5 — Empty/Error State for Map Canvas

When `useMap()` fails (network error, server error, or the data is empty), the canvas
currently shows a solid dark background with no indication of what went wrong.

Add an overlay:
```
If isLoading: show a centered spinner ("Loading map…")
If isError: show centered message "Could not load map. Check your connection." + Retry button
If data is empty array: show "No terrain data for this area"
```

---

## Files to Change

| File | Change |
|---|---|
| `web/src/api/client.ts` | Add `searchMap(params)` method |
| `web/src/api/hooks/api.hooks.ts` | Add `useMapSearch()` query hook |
| `web/src/pages/MapPage.tsx` | Fix initial viewport to center on player city; add error/loading overlays; verify cell inspector fields |
| `web/src/components/game/MapSearchPanel.tsx` | Create — "Find Cell" sidebar panel |

---

## Definition of Done

- [x] Map canvas renders terrain tiles after Phase 10.1 URL fix (confirmed in browser)
- [x] Initial viewport centers on the player's city coordinates, not a hardcoded position
- [x] Clicking a map tile loads and displays all cell fields (terrain, buildability, occupant)
- [x] March form "Look Up Cell" populates cell data correctly after Phase 10.1 fix
- [x] March form shows warning when target cell is a lake or non-buildable terrain
- [x] "Find Cell" search panel exists on MapPage, calls `GET /v1/map/search`, and shows results
- [x] "Jump to" from search results re-centers the viewport on the found cell
- [x] Map canvas shows loading spinner while data is fetching
- [x] Map canvas shows a meaningful error message (with retry) when the fetch fails

---

## Completion Tasks

- [x] Create completion log at `roadmap/completion_logs/phase-10.6.md`
- [x] Begin Phase 10.7 (Dashboard & Game State Display)

---

*10.6 complete → begin 10.7 (Dashboard & Game State Display)*
