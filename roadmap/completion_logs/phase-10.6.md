# Phase 10.6 Completion Log — Map Page Fixes

**Completed:** 2026-03-26
**Status:** Done

---

## Investigation Notes

### Issue 1 — Viewport Rendering
MapPage already centered the viewport on the player's city via a `useEffect` triggered on `cities` load (lines 199–205). The initial state `{ x1: 0, y1: 0 }` is replaced as soon as the cities query resolves. No code change needed here.

### Issue 2 — Cell Inspector
The `CellTooltip` already showed: coordinates, terrain type, resource bonus, occupant (with "yours" badge), and barbarian camp. Only `isBuildable` was missing.

### Issue 3 — March Form "Look Up Cell"
The lookup was already wired correctly after Phase 10.1's URL fix. The display only showed raw coords + terrain + occupant. Missing: distance from city, resource bonus, and non-buildable warning.

### Issue 4 — Map Search
Backend `GET /v1/map/search?cx=&cy=&terrain=` existed and returned `{ x, y }`. No frontend integration existed.

### Issue 5 — Empty/Error State
Loading overlay already existed. Error and empty-data states were missing.

---

## Changes Made

### `web/src/api/client.ts`
- Added `searchMap({ cx, cy, terrain })` → `GET /v1/map/search?cx=&cy=&terrain=`
- Added `MapSearchResult` to type imports

### `web/src/hooks/api.hooks.ts`
- Added `useMapSearch(params)` — lazy query (`enabled: params !== null`), `staleTime: 60_000`, `retry: false` so 404 is surfaced immediately

### `web/src/components/game/MapSearchPanel.tsx` (new file)
- Collapsible "Find Cell" panel
- Terrain dropdown (Any / Plains / Forest / Hills / Mountains / Fertile)
- Center X/Y inputs (default to player city coords)
- Search button that triggers `useMapSearch`
- Shows found cell coords + "Jump to" button on success
- Shows "No empty X cells found" on 404 (checks `ApiError.status === 404`)
- Shows "Search failed" on other errors

### `web/src/pages/MapPage.tsx`
- Imported `MapSearchPanel`
- Destructured `isError` and `refetch` from `useMap`
- Added error overlay: "Could not load map. Check your connection." + Retry button
- Added empty-data overlay: "No terrain data for this area"
- `CellTooltip`: added `isBuildable` badge ("Buildable" / "Not buildable") styled green/muted
- Added `handleJumpTo(x, y)`: centers viewport on given coordinates and selects the cell
- Mounted `<MapSearchPanel>` at the bottom of the side panel, with `defaultCx/Cy` from player city and `onJumpTo={handleJumpTo}`

### `web/src/pages/ArmyPage.tsx`
- `SendMarchForm` lookup result now shows:
  - Terrain with resource bonus if present
  - Occupant name and owner, or "Unoccupied"
  - Distance in cells from the player's city (Euclidean, rounded to 1 dp)
  - Warning "⚠ Cannot march to this terrain" when `!isBuildable || terrain === 'lake'`

---

## Definition of Done

- [x] Initial viewport centers on the player's city (pre-existing; verified in code)
- [x] Clicking a map tile shows all cell fields: terrain, buildability badge, occupant, bonus, barbarian camp
- [x] March form "Look Up Cell" shows distance, bonus, occupant, and non-buildable warning
- [x] March form warns "Cannot march to this terrain" for lake / non-buildable cells
- [x] "Find Cell" search panel on MapPage calls `GET /v1/map/search` and shows results
- [x] "Jump to" from search results re-centers the viewport and selects the cell
- [x] Map canvas shows loading spinner while data is fetching (pre-existing)
- [x] Map canvas shows error message with Retry button when fetch fails
- [x] Map canvas shows "No terrain data for this area" when data is empty
