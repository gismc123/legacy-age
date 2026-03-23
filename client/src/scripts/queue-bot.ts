/**
 * queue-bot.ts — Process a priority build list in order, waiting for each upgrade.
 *
 * Usage: npm run queue-bot -- farm:5,sawmill:3,quarry:3,mine:3
 *
 * Demonstrates stateful, multi-step automation.
 */

import { ApiClient } from '../api-client';
import { ApiError } from '../types/errors';
import { ensureAuthenticated } from '../auth';
import { config } from '../config';
import { waitTicks } from '../utils/sleep';
import type { BuildingInfo } from '../types/api';

// Explicit type annotation breaks the circular-initializer inference issue
// without needing a `let` re-assignment.
const client: ApiClient = new ApiClient(config.serverUrl, () => ensureAuthenticated(client));

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface BuildTarget {
  type: string;
  targetLevel: number;
}

// ---------------------------------------------------------------------------
// CLI arg parsing
// ---------------------------------------------------------------------------

function parsePriorityList(): BuildTarget[] {
  const raw = process.argv[2];
  if (raw === undefined || raw.startsWith('--')) {
    console.error('Usage: npm run queue-bot -- farm:5,sawmill:3,quarry:3,mine:3');
    process.exit(1);
  }
  return raw.split(',').map((entry) => {
    const colonIdx = entry.indexOf(':');
    if (colonIdx === -1) {
      console.error(`[ERROR] Invalid entry: "${entry}". Expected format: buildingType:level`);
      process.exit(1);
    }
    const type = entry.slice(0, colonIdx).trim();
    const levelStr = entry.slice(colonIdx + 1).trim();
    const targetLevel = parseInt(levelStr, 10);
    if (isNaN(targetLevel) || targetLevel < 1) {
      console.error(`[ERROR] Invalid level for "${type}": "${levelStr}"`);
      process.exit(1);
    }
    return { type, targetLevel };
  });
}

function ts(): string {
  return new Date().toISOString();
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const cityId = config.cityId;
  const priorityList = parsePriorityList();

  for (const target of priorityList) {
    const { type, targetLevel } = target;

    // Get current building level
    const buildings = await client.getBuildings(cityId);
    const building = buildings.find((b: BuildingInfo) => b.buildingType === type);
    if (building === undefined) {
      console.error(`[ERROR] Building type "${type}" not found in city.`);
      process.exit(1);
    }

    let currentLevel = building.level;

    if (currentLevel >= targetLevel) {
      console.log(`[${ts()}] ${type} is already at Lv${currentLevel} — skipping.`);
      continue;
    }

    console.log(`[${ts()}] ${type}: Lv${currentLevel} → Lv${targetLevel}`);

    while (currentLevel < targetLevel) {
      const nextLevel = currentLevel + 1;

      // ── i. Check resource balance ────────────────────────────────────────
      const res = await client.getResources(cityId);
      const totalBalance = res.food + res.wood + res.stone + res.iron + res.gold;
      if (totalBalance < 10) {
        const perTickTotal =
          res.perTick.food + res.perTick.wood + res.perTick.stone + res.perTick.iron;
        const ticksNeeded = perTickTotal > 0 ? Math.ceil(100 / perTickTotal) + 5 : 10;
        console.log(`[${ts()}] Waiting ~${ticksNeeded} ticks for resources...`);
        await waitTicks(ticksNeeded);
        continue;
      }

      // ── ii. Check queue slot ─────────────────────────────────────────────
      const q = await client.getQueue(cityId);
      if (q.build !== null) {
        console.log(
          `[${ts()}] Build slot busy (${q.build.buildingType ?? 'unknown'} Lv${q.build.targetLevel}) — waiting ${q.build.ticksRemaining + 1} ticks`,
        );
        await waitTicks(q.build.ticksRemaining + 1);
        continue;
      }

      // ── iii. Enqueue build ───────────────────────────────────────────────
      try {
        const item = await client.enqueueBuild(cityId, type);
        console.log(
          `[${ts()}] Enqueued ${type} → Lv${item.targetLevel} (${item.ticksTotal} ticks)`,
        );
      } catch (err) {
        if (err instanceof ApiError && err.status === 400) {
          const detail = err.detail.toLowerCase();
          if (detail.includes('resource') || detail.includes('insufficient')) {
            console.log(`[${ts()}] Insufficient resources — waiting 10 ticks...`);
            await waitTicks(10);
            continue;
          } else if (
            detail.includes('slot') ||
            detail.includes('occupied') ||
            detail.includes('progress')
          ) {
            console.log(`[${ts()}] Queue slot occupied — waiting 5 ticks`);
            await waitTicks(5);
            continue;
          }
        }
        throw err;
      }

      // ── iv. Poll until build completes ───────────────────────────────────
      let queueClear = false;
      while (!queueClear) {
        await waitTicks(5);
        const qPoll = await client.getQueue(cityId);
        if (qPoll.build === null) {
          queueClear = true;
        } else if (qPoll.build.buildingType === type) {
          console.log(
            `[${ts()}] ${type} → Lv${nextLevel}: ${qPoll.build.ticksRemaining} ticks remaining`,
          );
        }
      }

      // ── v. Increment level ───────────────────────────────────────────────
      currentLevel = nextLevel;
      console.log(`[${ts()}] ${type} reached Lv${currentLevel}`);
    }
  }

  console.log(`[${ts()}] Queue-bot complete — all targets reached`);
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error('[ERROR]', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
