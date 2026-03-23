/**
 * status.ts — City dashboard snapshot
 *
 * Usage: npm run status
 * Designed to run as a cron job every minute. Prints a formatted city
 * dashboard (resources, queues, garrison, active marches) then exits 0.
 */

import { ApiClient } from '../api-client';
import { ensureAuthenticated } from '../auth';
import { config } from '../config';
import { printQueueStatus, printResourceTable } from '../utils/display';

// Explicit type annotation breaks the circular-initializer inference issue
// without needing a `let` re-assignment.
const client: ApiClient = new ApiClient(config.serverUrl, () => ensureAuthenticated(client));

async function main(): Promise<void> {
  const cityId = config.cityId;

  const [city, resources, queue, army, marches] = await Promise.all([
    client.getCity(cityId),
    client.getResources(cityId),
    client.getQueue(cityId),
    client.getArmy(cityId),
    client.getMarches(cityId),
  ]);

  // Header
  const header = `═══ ${city.name} (${city.coordX}, ${city.coordY}) `;
  console.log(header + '═'.repeat(Math.max(0, 44 - header.length)));

  // Resource table
  printResourceTable(resources, resources.perTick);

  // Queue status
  console.log('');
  printQueueStatus(queue);

  // Garrison (non-zero units only)
  const garrison = Object.entries(army)
    .filter(([, n]) => (n as number) > 0)
    .map(([unit, n]) => `${unit.charAt(0).toUpperCase() + unit.slice(1)} ×${n as number}`)
    .join('  ');
  console.log('');
  console.log(`Garrison: ${garrison || '(empty)'}`);

  // Active marches (server already excludes completed)
  const activeMarches = marches.filter((m) => m.phase !== 'completed');
  console.log('');
  console.log(`Active Marches: ${activeMarches.length}`);
  for (const m of activeMarches) {
    const dir = m.phase === 'returning' ? 'returning' : `to (${m.targetX}, ${m.targetY})`;
    console.log(`  March ${dir} — arrives in ${m.ticksRemaining} ticks`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error('[ERROR]', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
