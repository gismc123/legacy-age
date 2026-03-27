# Phase 10.3 Completion Log — Unit Training UI

**Completed:** 2026-03-26
**Status:** Done

## Backend Contract Confirmed

The DTO (`src/military/dto/enqueue-train.dto.ts`) uses:
- `unitSlug: string` (not `unitType`)
- `count: number` (not `amount`)

Valid slugs: `militia`, `swordsman`, `pikeman`, `archer`, `crossbow`, `cavalry`, `catapult`

The response (`TrainQueueItemDto`) returns `queueItemId`, `unitSlug`, `count`, `ticksTotal`,
`ticksRemaining`, `progressPct`, `estimatedCompletionAt`, `costDeducted`.

The roadmap used slightly different field names (`unitType`/`amount`) — implementation
uses the actual backend field names.

## Changes Made

| File | Action |
|---|---|
| `web/src/api/client.ts` | Added `TrainUnitsResponse` interface and `trainUnits(cityId, dto)` method calling `POST /v1/cities/:id/train` |
| `web/src/hooks/api.hooks.ts` | Added `useTrainUnits()` mutation hook; also imports `useMutation`, `useQueryClient`, `useAuthStore`; invalidates `queue` and `resources` on success |
| `web/src/components/game/TrainUnitsCard.tsx` | Created new component with one row per unit type (all 7 backend slugs); per-row amount input, Train button, inline success toast, inline error messages |
| `web/src/pages/ArmyPage.tsx` | Imported and rendered `<TrainUnitsCard />` between GarrisonTable card and Send March card |

## Notes

- `TrainUnitsCard` handles the 402 (insufficient resources) and 409 (queue full) error
  cases with user-friendly inline messages per row.
- Resources query is also invalidated on success so `ResourceBar` reflects the deducted cost.
- The existing `GarrisonTable` and `SendMarchForm` are unmodified.

## Next Phase

Begin Phase 10.4 — Hospital UI.
