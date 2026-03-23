/**
 * farm-rush.ts — Upgrade Farm buildings to a target level automatically.
 *
 * Usage: npm run farm-rush -- --target 5
 * Default target: 3
 *
 * Demonstrates the complete Build-and-Wait automation pattern.
 */

import { ApiClient } from '../api-client';
import { ApiError } from '../types/errors';
import { ensureAuthenticated } from '../auth';
import { config } from '../config';
import { printQueueStatus } from '../utils/display';
import { pollUntil, waitTicks } from '../utils/sleep';
import type { CityQueue } from '../types/api';

// Explicit type annotation breaks the circular-initializer inference issue
// without needing a `let` re-assignment.
const client: ApiClient = new ApiClient(config.serverUrl, () => ensureAuthenticated(client));

// ---------------------------------------------------------------------------
// CLI arg parsing
// ---------------------------------------------------------------------------

function parseTarget(): number {
  const idx = process.argv.indexOf('--target');
  if (idx !== -1) {
    const argVal = process.argv[idx + 1];
    if (argVal !== undefined) {
      const n = parseInt(argVal, 10);
      if (!isNaN(n) && n >= 1) return n;
    }
  }
  return 3;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const cityId = config.cityId;
  const targetLevel = parseTarget();

  // Discover current farm level from the buildings endpoint.
  // NOTE: Requires GET /v1/cities/:cityId/buildings on the server.
  const buildings = await client.getBuildings(cityId);
  const farm = buildings.find((b) => b.buildingType === 'farm');
  if (farm === undefined) {
    console.error('[ERROR] No farm building found in this city.');
    process.exit(1);
  }

  let currentLevel = farm.level;

  if (currentLevel >= targetLevel) {
    console.log(
      `Farm is already at Lv${currentLevel} — target Lv${targetLevel} reached. Nothing to do.`,
    );
    process.exit(0);
  }

  console.log(`Farm is currently Lv${currentLevel}. Upgrading to Lv${targetLevel}...`);

  // Check if a farm build is already in progress; if so, skip ahead to polling.
  const initialQueue = await client.getQueue(cityId);
  if (initialQueue.build?.buildingType === 'farm') {
    console.log(
      `Farm Lv${initialQueue.build.targetLevel} upgrade already in progress — resuming poll.`,
    );
    currentLevel = initialQueue.build.targetLevel - 1;
  }

  while (currentLevel < targetLevel) {
    const nextLevel = currentLevel + 1;

    // ── Check slot and resources; retry until we can enqueue ──────────────
    let enqueued = false;
    while (!enqueued) {
      // Check queue slot first
      const q = await client.getQueue(cityId);
      if (q.build !== null && q.build.buildingType !== 'farm') {
        console.log(
          `Build slot occupied by ${q.build.buildingType ?? 'unknown'} (Lv${q.build.targetLevel}) — waiting ${q.build.ticksRemaining + 1} ticks`,
        );
        await waitTicks(q.build.ticksRemaining + 1);
        continue;
      }
      if (q.build?.buildingType === 'farm') {
        // Farm already enqueued (re-entry); go straight to poll
        enqueued = true;
        break;
      }

      // Check resources (if critically low, wait before attempting enqueue)
      const res = await client.getResources(cityId);
      const totalResources = res.food + res.wood + res.stone + res.iron + res.gold;
      if (totalResources < 10) {
        console.log(`Insufficient resources for Farm Lv${nextLevel} — waiting 10 ticks`);
        await waitTicks(10);
        continue;
      }

      // Attempt enqueue
      try {
        const item = await client.enqueueBuild(cityId, 'farm');
        console.log(`Farm Lv${item.targetLevel} upgrade enqueued — ${item.ticksTotal} ticks`);
        enqueued = true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 400) {
          const detail = err.detail.toLowerCase();
          if (detail.includes('resource') || detail.includes('insufficient')) {
            const res2 = await client.getResources(cityId);
            const perTickTotal =
              res2.perTick.food + res2.perTick.wood + res2.perTick.stone + res2.perTick.iron;
            const estimatedTicks = perTickTotal > 0 ? Math.ceil(100 / perTickTotal) + 5 : 10;
            console.log(
              `Insufficient resources for Farm Lv${nextLevel} — waiting ~${estimatedTicks} ticks`,
            );
            await waitTicks(estimatedTicks);
          } else if (
            detail.includes('slot') ||
            detail.includes('occupied') ||
            detail.includes('progress')
          ) {
            console.log('Build slot occupied — waiting 5 ticks');
            await waitTicks(5);
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }
    }

    // ── Poll until build queue is clear ─────────────────────────────────────
    await pollUntil<CityQueue>({
      fn: () => client.getQueue(cityId),
      until: (q) => q.build === null,
      every: 5,
      timeout: 300,
      onPoll: (q) => {
        if (q.build !== null) printQueueStatus(q);
      },
    });

    currentLevel = nextLevel;
    console.log(`Farm reached Lv${currentLevel}`);
  }

  console.log(`Farm-rush complete: Farm is now Lv${targetLevel}`);
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error('[ERROR]', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
