# Phase 10.4 Completion Log — Hospital UI

**Completed:** 2026-03-26
**Status:** Done

## Backend Contract (Confirmed — differs from roadmap)

**GET /v1/cities/:id/hospital:**
```json
{
  "storageCap": number,
  "wounded": { "archer": 42, "swordsman": 5 },
  "totalWounded": number,
  "activeQueue": null | {
    "id": "uuid",
    "unitSlug": "archer",
    "count": 42,
    "ticksRemaining": number,
    "ticksTotal": number,
    "progressPct": number,
    "estimatedCompletionAt": "ISO-8601",
    "cost": { food, wood, stone, iron, gold }
  }
}
```

**POST body:** `{ unitSlug: string; count: number }` — NOT `{ amount }` as roadmap stated.

**POST response:** `{ queueItemId, unitSlug, count, ticksTotal, ticksRemaining, progressPct, estimatedCompletionAt, costDeducted }`

**DELETE response:** `{ refunded: { food, wood, stone, iron, gold }, cancelledAt }` — NOT `{ refunded: number }`.

## Changes Made

| File | Action |
|---|---|
| `web/src/api/client.ts` | Added `HospitalActiveQueue`, `HospitalResponse`, `HealOrderResponse` interfaces; added `getHospital`, `healUnits`, `cancelHeal` methods |
| `web/src/hooks/api.hooks.ts` | Added `useHospital()` (polls 10 s), `useHealUnits()`, `useCancelHeal()` — each invalidates `hospital` and `resources` on success |
| `web/src/components/game/HospitalCard.tsx` | Created component covering all three states: no wounded, wounded+idle, active heal order with progress bar |
| `web/src/pages/ArmyPage.tsx` | Imported and rendered `<HospitalCard />` between GarrisonTable and TrainUnitsCard |

## UI States Implemented

- **State A:** "No wounded units" — greyed message
- **State B:** Per-unit-type rows with count display, amount input, Heal button, inline errors
- **State C:** Progress bar, completion time, Cancel button with refund message on success

## Next Phase

Begin Phase 10.5 — Queue Page Completeness.
