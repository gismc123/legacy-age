/**
 * scout-map.ts — Render a rectangular map section as ASCII art.
 *
 * Usage: npm run scout-map -- <x1> <y1> <x2> <y2>
 * Example: npm run scout-map -- 390 390 410 410  (21×21 viewport)
 *
 * Demonstrates the Spatial API in a headless context.
 */

import { ApiClient } from '../api-client';
import { ensureAuthenticated } from '../auth';
import { config } from '../config';
import { printMapRow } from '../utils/display';
import type { CellDetail } from '../types/api';

// Explicit type annotation breaks the circular-initializer inference issue
// without needing a `let` re-assignment.
const client: ApiClient = new ApiClient(config.serverUrl, () => ensureAuthenticated(client));

// ---------------------------------------------------------------------------
// CLI arg parsing
// ---------------------------------------------------------------------------

function parseArgs(): { x1: number; y1: number; x2: number; y2: number } {
  const args = process.argv.slice(2).map(Number);
  if (args.length < 4 || args.some(isNaN)) {
    console.error('Usage: npm run scout-map -- <x1> <y1> <x2> <y2>');
    process.exit(1);
  }
  const [x1, y1, x2, y2] = args as [number, number, number, number];
  return { x1, y1, x2, y2 };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function validate(x1: number, y1: number, x2: number, y2: number): void {
  const inRange = (n: number) => n >= 0 && n <= 799;
  if (!inRange(x1) || !inRange(y1) || !inRange(x2) || !inRange(y2)) {
    console.error('[ERROR] All coordinates must be in [0, 799].');
    process.exit(1);
  }
  if (x2 < x1 || y2 < y1) {
    console.error('[ERROR] x2 must be >= x1 and y2 must be >= y1.');
    process.exit(1);
  }
  const w = x2 - x1 + 1;
  const h = y2 - y1 + 1;
  if (w > 100 || h > 100) {
    console.error('[ERROR] Viewport window must be ≤ 100×100.');
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const { x1, y1, x2, y2 } = parseArgs();
  validate(x1, y1, x2, y2);

  const w = x2 - x1 + 1;
  const h = y2 - y1 + 1;
  console.log(`Viewport: (${x1},${y1}) to (${x2},${y2})  [${w}×${h}]\n`);

  const cells = await client.getMapView(x1, y1, x2, y2);

  // Group cells by y-coordinate
  const rowMap = new Map<number, CellDetail[]>();
  for (const cell of cells) {
    const existing = rowMap.get(cell.y);
    if (existing !== undefined) {
      existing.push(cell);
    } else {
      rowMap.set(cell.y, [cell]);
    }
  }

  // Print rows sorted by ascending y
  const sortedYs = [...rowMap.keys()].sort((a, b) => a - b);
  for (const y of sortedYs) {
    const rowCells = rowMap.get(y);
    if (rowCells !== undefined) printMapRow(rowCells, config.username);
  }

  // Legend
  console.log(
    '\nLegend: . plains  f forest  h hills  M mountains  F fertile  ~ lake  R ruins  X city  @ own city',
  );

  // Occupied cells summary
  const occupied = cells.filter((c) => c.occupant !== null);
  if (occupied.length > 0) {
    console.log('\nOccupied cells:');
    for (const c of occupied) {
      const occ = c.occupant;
      if (occ !== null) {
        console.log(`  (${c.x},${c.y}) — "${occ.cityName}" owned by ${occ.ownerUsername}`);
      }
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error('[ERROR]', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
