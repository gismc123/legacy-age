/**
 * auto-battle.ts — Attack the nearest ruins camp and print the battle report.
 *
 * Usage: npm run auto-battle
 * Optional: npm run auto-battle -- --unit archer:50,militia:100
 *
 * Demonstrates the complete March-and-Report automation pattern.
 */

import { ApiClient } from '../api-client';
import { ensureAuthenticated } from '../auth';
import { config } from '../config';
import { printBattleReport } from '../utils/display';
import { pollUntil } from '../utils/sleep';
import type { MarchDetail } from '../types/api';

// Explicit type annotation breaks the circular-initializer inference issue
// without needing a `let` re-assignment.
const client: ApiClient = new ApiClient(config.serverUrl, () => ensureAuthenticated(client));

// ---------------------------------------------------------------------------
// CLI arg parsing
// ---------------------------------------------------------------------------

function parseUnits(): Record<string, number> | null {
  const idx = process.argv.indexOf('--unit');
  if (idx === -1) return null;
  const rawArg = process.argv[idx + 1];
  if (rawArg === undefined) return null;
  const units: Record<string, number> = {};
  for (const part of rawArg.split(',')) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const slug = part.slice(0, colonIdx);
    const count = parseInt(part.slice(colonIdx + 1), 10);
    if (slug.length > 0 && !isNaN(count) && count > 0) units[slug] = count;
  }
  return Object.keys(units).length > 0 ? units : null;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const cityId = config.cityId;

  // 1. Get city coordinates
  const city = await client.getCity(cityId);
  const { coordX: cx, coordY: cy } = city;

  // 2. Find nearest ruins
  const ruinsCoord = await client.searchMap(cx, cy, 'ruins');
  const { x: rx, y: ry } = ruinsCoord;
  console.log(`Nearest ruins at (${rx},${ry})`);

  // 3. Show camp details
  const cell = await client.getCell(rx, ry);
  if (cell.barbarianCamp !== undefined) {
    const { level, garrison } = cell.barbarianCamp;
    const garrisonStr = Object.entries(garrison)
      .filter(([, n]) => (n as number) > 0)
      .map(([u, n]) => `${u}×${n as number}`)
      .join(' ');
    console.log(`Camp level ${level} — garrison: ${garrisonStr || '(empty)'}`);
  }

  // 4. Build march composition
  let units: Record<string, number>;
  const argUnits = parseUnits();
  if (argUnits !== null) {
    units = argUnits;
  } else {
    const army = await client.getArmy(cityId);
    const militia = (army['militia'] as number | undefined) ?? 0;
    const archer = (army['archer'] as number | undefined) ?? 0;
    if (militia < 100 || archer < 50) {
      console.error(
        `[ERROR] Insufficient garrison for default army (need ≥100 militia, ≥50 archers; have militia:${militia} archer:${archer})`,
      );
      process.exit(1);
    }
    units = { militia: 100, archer: 50 };
  }

  // 5. Send march
  const march = await client.sendMarch(cityId, rx, ry, units, true);
  console.log(`March sent — ${march.ticksTotal} ticks to arrive`);

  // 6. Poll until completed (ticksTotal × 3 covers return journey + buffer)
  const completed = await pollUntil<MarchDetail>({
    fn: () => client.getMarch(march.id),
    until: (m) => m.phase === 'completed',
    every: 5,
    timeout: march.ticksTotal * 3,
    onPoll: (m) => {
      console.log(`  [march] phase=${m.phase}  ticks remaining=${m.ticksRemaining}`);
    },
  });

  // 7. Fetch and display battle report
  const { battleId } = completed;
  if (battleId === undefined) {
    console.log('March completed without a battle (no battle ID).');
    return;
  }

  const battle = await client.getBattle(battleId);
  printBattleReport(battle);
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error('[ERROR]', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
