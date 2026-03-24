# Legacy Age — How to Play

**Audience:** Anyone who has never played a browser strategy game.
No technical knowledge assumed.

---

## The World

The game world is an **800 × 800 grid** of cells — 640,000 cells in total. Each cell has a terrain type that affects how well your city can produce resources. The world is generated once and never changes: where you settle matters.

### Terrain Types

| Terrain | Production Bonus | Notes |
|---|---|---|
| Plains | None | Most common (~40% of the map) |
| Forest | +20% Wood | Good for early building |
| Hills | +20% Stone | Useful for mid-game construction |
| Mountains | +20% Iron | Important for military units |
| Fertile Valley | +20% Food | Best starting location |
| Lake | None | Cannot build here |
| Ancient Ruins | None | Barbarian camp — fight to loot |

The terrain bonus applies automatically to the matching production building in your city (e.g., settling on a Forest tile increases your Sawmill output by 20%).

---

## Your City

Your city is placed automatically when you register. It cannot be moved. Every player gets one city in the current version of the game.

Your city contains:
- **4 production buildings:** Farm, Sawmill, Quarry, Mine — each produces one resource per tick
- **Garrison:** where your armies are trained and stationed
- **Build queue:** one upgrade slot (only one building can be upgraded at a time)
- **Research slot:** one research can be in progress at a time

You start with the following resources:

| Resource | Starting Amount |
|---|---|
| Food | 500 |
| Wood | 500 |
| Stone | 300 |
| Iron | 200 |
| Gold | 0 |

---

## The Tick

The game clock advances once per second. Each advance is called a **tick**.

- All timers in the game are measured in ticks
- "480 ticks remaining" means "480 seconds remaining" (8 minutes)
- The server keeps ticking even when you are offline — your buildings produce, your queues count down, and your armies march whether you are logged in or not
- Plan your build queue before you log off

---

## Economy

### The Five Resources

| Resource | Produced by | Primary uses |
|---|---|---|
| Food | Farm | Army upkeep, unit training |
| Wood | Sawmill | Building upgrades, early units |
| Stone | Quarry | Building upgrades |
| Iron | Mine | Military units, advanced buildings |
| Gold | Not produced | Research, advanced costs |

Gold is not produced by any building in the current version. It is obtained through combat loot.

### Production Rates

Production scales with building level using the formula `base × 1.5^(level−1)`. The table below shows output per tick for each building at each level.

| Level | Farm (Food/tick) | Sawmill (Wood/tick) | Quarry (Stone/tick) | Mine (Iron/tick) |
|---|---|---|---|---|
| 1 | 10.00 | 8.00 | 6.00 | 4.00 |
| 2 | 15.00 | 12.00 | 9.00 | 6.00 |
| 3 | 22.50 | 18.00 | 13.50 | 9.00 |
| 4 | 33.75 | 27.00 | 20.25 | 13.50 |
| 5 | 50.63 | 40.50 | 30.38 | 20.25 |
| 6 | 75.94 | 60.75 | 45.56 | 30.38 |
| 7 | 113.91 | 91.13 | 68.34 | 45.56 |
| 8 | 170.86 | 136.69 | 102.52 | 68.34 |
| 9 | 256.29 | 205.03 | 153.77 | 102.52 |
| 10 | 384.43 | 307.55 | 230.66 | 153.77 |

A terrain bonus (where applicable) multiplies the output of the corresponding building by 1.20.

---

## Build Queue

Your city has one build slot. Only one building can be upgraded at a time.

**Rules:**
- Resources are deducted **immediately** when you start an upgrade
- You cannot start a second upgrade while one is in progress
- Cancelling an in-progress upgrade returns **50% of the remaining cost** (not the full cost, and not what has already been spent)
- The queue continues counting down while you are offline

### Upgrade Duration

Duration doubles with each level: `base_time × 2^(current_level−1)` ticks.

The table below uses the Farm as an example. All four production buildings share the same base time of 30 ticks.

| Upgrade | Duration | Human time |
|---|---|---|
| Level 1 → 2 | 30 ticks | 30 seconds |
| Level 2 → 3 | 60 ticks | 1 minute |
| Level 3 → 4 | 120 ticks | 2 minutes |
| Level 4 → 5 | 240 ticks | 4 minutes |
| **Level 5 → 6** | **480 ticks** | **8 minutes** |
| Level 6 → 7 | 960 ticks | 16 minutes |
| Level 7 → 8 | 1,920 ticks | 32 minutes |
| Level 8 → 9 | 3,840 ticks | 1 hour 4 minutes |
| Level 9 → 10 | 7,680 ticks | 2 hours 8 minutes |

Buildings can be upgraded up to level 20. Durations continue to double at every level.

---

## Research

Research provides permanent bonuses to your city and armies. One research can be in progress at a time, and that slot is shared across your whole account (not per-city).

Research bonuses are **permanent and cumulative** — each level adds to the last.

### Available Research

| Research | Effect per Level | Max Level | Costs |
|---|---|---|---|
| Advanced Agriculture | +5% Food production | 10 | Stone, Gold |
| Engineering | −5% build time | 10 | Wood, Stone, Gold |
| Military Doctrine | +3% unit ATK | 10 | Iron, Gold |
| Supply Lines | +5% carry capacity | 10 | Wood, Iron, Gold |

Example: Military Doctrine at level 3 gives your units +9% ATK permanently.

---

## Combat

### Unit Stats

| Unit | Range | Speed | ATK | DEF | HP | Carry | Train Time | Cost (F / W / I) |
|---|---|---|---|---|---|---|---|---|
| Militia | 1 | 3 | 15 | 5 | 80 | 100 | 10 s | 20 / 5 / 0 |
| Swordsman | 1 | 4 | 30 | 20 | 150 | 50 | 20 s | 20 / 0 / 30 |
| Pikeman | 1 | 3 | 25 | 30 | 180 | 50 | 20 s | 20 / 0 / 25 |
| Cavalry | 1 | 10 | 45 | 15 | 200 | 300 | 30 s | 30 / 0 / 50 |
| Archer | 2 | 5 | 35 | 8 | 100 | 10 | 20 s | 20 / 20 / 0 |
| Crossbow | 3 | 4 | 50 | 10 | 110 | 20 | 25 s | 20 / 15 / 0 |
| Catapult | 4 | 2 | 120 | 5 | 200 | 0 | 60 s | 0 / 100 / 80 |

**Stat meanings:**
- **Range** — how many combat rounds before this unit can attack (range 1 = fights from round 1; range 4 = stands back until the melee is thinned out)
- **Speed** — cells per tick when marching; the whole army moves at the speed of the *slowest* unit
- **ATK** — damage dealt per unit to the enemy each round
- **DEF** — damage absorbed per unit; reduces incoming damage
- **HP** — total hit points per unit; a unit is killed when HP reaches 0
- **Carry** — maximum resources one unit of this type can carry home from a battle (Catapults carry nothing)

### How Combat Works

Combat is resolved in up to 50 rounds. Each round has two phases:

1. **Ranged phase** — units with Range > 1 fire first. A unit with Range 4 fires in rounds 1, 2, and 3 before melee begins; a unit with Range 2 fires one round before closing to melee.
2. **Melee phase** — Range 1 units fight.

**Damage formula (plain English):** Multiply ATK by the number of attacking units, then subtract the total DEF of all defending units. The result is shared as damage across the defenders, with a minimum of 1 damage per round (so DEF can reduce but never fully prevent damage).

### Carry Capacity and Loot

When you win a battle, your army loots resources from the defeated side. The total loot is limited by the combined **Carry** of all surviving units. Cavalry (Carry 300) are excellent looters; Catapults (Carry 0) take nothing home.

If you attack an enemy city and win, you take **10% of their stored resources**, up to your army's carry limit.

Resources are looted in priority order: Food → Wood → Stone → Iron → Gold.

### Auto-Retreat

When you send an army, you can enable the **auto-retreat** flag. If your army's remaining HP drops to 10% of its starting HP, the army automatically breaks off combat and marches home — even if it has not yet won. This prevents total destruction but means you will not collect loot from an unfinished battle.

Use auto-retreat when:
- You are not sure if you can win
- You want to preserve your units for a follow-up attack
- You are attacking barbarians for the first time

---

## Battle Reports

After every battle, a round-by-round log is recorded. Each line shows:

| Field | Meaning |
|---|---|
| `actor` | The side attacking this round (attacker or defender) |
| `target` | The side being attacked |
| `phase` | `ranged` or `melee` |
| `damage` | Total HP removed from the target this round |
| `killed` | Number of units killed this round |
| `remaining` | Surviving units on the target side after this round |

**Outcome types:**
- **Attacker wins** — all defenders killed or retreated; attacker collects loot
- **Defender wins** — all attackers killed or retreated; no loot changes hands
- **Draw** — 50 rounds completed with both sides still alive; attacker retreats empty-handed

Reading your battle reports shows you exactly why you won or lost: which unit type took the most damage, how many rounds the fight lasted, and whether your carry capacity was the limiting factor on loot.

---

## Marching

Travel time is calculated as: `distance ÷ slowest unit's speed`, rounded up to the nearest tick.

Distance is measured as the Chebyshev distance (diagonal moves count as 1, not √2).

**What happens when your army arrives:**

| Target cell | Outcome |
|---|---|
| Empty cell | Army arrives, finds nothing, and immediately marches home |
| Ancient Ruins (barbarian camp) | Combat resolves; winner takes fixed loot if attacker wins |
| Enemy city | Combat resolves; winner takes 10% of loser's resources (up to carry limit) |

Your army marches home after every engagement, whether it wins, loses, or finds an empty cell.

---

## Tips for New Players

1. **Upgrade Farm first** — Food is consumed by every unit you train and maintain. Running out of Food stalls everything.
2. **Settle near Fertile Valley terrain if you can** — the +20% Food bonus compounds with Farm upgrades and is permanent.
3. **Start with Militia** — they are cheap (20 Food, 5 Wood) and train in 10 seconds. Enough for early barbarian camps.
4. **Always use auto-retreat on your first barbarian attacks** — you do not know the camp strength yet; let your army come home safely and read the battle report.
5. **Level 5+ upgrades take meaningful time** — an L5→L6 Farm upgrade takes 8 minutes. Plan your queue 1–2 levels ahead and start long upgrades before you log off.
6. **Check the map before you march** — use the API or map view to inspect a cell before sending troops. Marching to an empty cell wastes time.
7. **Read your battle reports** — they show exactly which units died in which round and why. This is how you learn what army composition works.
8. **Carry capacity limits your loot** — a Militia-only army (Carry 100 each) will leave most loot behind. Add a few Cavalry for serious raiding.
