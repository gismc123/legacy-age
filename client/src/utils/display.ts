import type { BattleReport, CellDetail, CityQueue, ResourceSet } from '../types/api';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

const DIVIDER = '═'.repeat(43);

function fmtNum(n: number): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function progressBar(pct: number, width: number): string {
  const filled = Math.min(width, Math.round((pct / 100) * width));
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

// ---------------------------------------------------------------------------
// printResourceTable
// ---------------------------------------------------------------------------

// Column inner widths (not counting │ borders)
const C1 = 12; // Resource name
const C2 = 14; // Balance
const C3 = 13; // Per Tick

function tableBorder(pos: 'top' | 'mid' | 'bot'): string {
  const [l, m, r] =
    pos === 'top' ? ['┌', '┬', '┐'] : pos === 'mid' ? ['├', '┼', '┤'] : ['└', '┴', '┘'];
  return l + '─'.repeat(C1) + m + '─'.repeat(C2) + m + '─'.repeat(C3) + r;
}

function tableRow(name: string, balance: string, tick: string): string {
  const col1 = (' ' + name).padEnd(C1);
  const col2 = balance.padStart(C2 - 2) + '  ';
  const col3 = '   ' + tick.padEnd(C3 - 3);
  return `│${col1}│${col2}│${col3}│`;
}

const RESOURCE_ORDER: Array<keyof ResourceSet> = ['food', 'wood', 'stone', 'iron', 'gold'];
const RESOURCE_LABELS: Record<keyof ResourceSet, string> = {
  food: 'Food',
  wood: 'Wood',
  stone: 'Stone',
  iron: 'Iron',
  gold: 'Gold',
};

export function printResourceTable(resources: ResourceSet, perTick: ResourceSet): void {
  console.log(tableBorder('top'));
  console.log(tableRow('Resource', 'Balance', 'Per Tick'));
  console.log(tableBorder('mid'));
  for (const key of RESOURCE_ORDER) {
    const tick = perTick[key];
    const sign = tick >= 0 ? '+' : '';
    console.log(tableRow(RESOURCE_LABELS[key], fmtNum(resources[key]), `${sign}${fmtNum(tick)}`));
  }
  console.log(tableBorder('bot'));
}

// ---------------------------------------------------------------------------
// printQueueStatus
// ---------------------------------------------------------------------------

export function printQueueStatus(queue: CityQueue): void {
  const BAR_WIDTH = 20;

  function slotLine(label: string, item: CityQueue['build']): string {
    if (item === null) {
      return `${label.padEnd(16)}[empty]`;
    }
    const bar = progressBar(item.progressPct, BAR_WIDTH);
    const pct = item.progressPct.toFixed(1);
    const type = item.buildingType ?? item.researchType ?? '?';
    return `${label.padEnd(16)}[${bar}] ${pct}% — ${type} → Lv${item.targetLevel} — ${item.ticksRemaining} ticks remaining`;
  }

  console.log(slotLine('Build Queue:', queue.build));
  console.log(slotLine('Research Queue:', queue.research));
}

// ---------------------------------------------------------------------------
// printMapRow
// ---------------------------------------------------------------------------

const TERRAIN_CHAR: Record<string, string> = {
  plains: '.',
  forest: 'f',
  hills: 'h',
  mountains: 'M',
  fertile: 'F',
  lake: '~',
  ruins: 'R',
};

function terrainChar(
  cell: CellDetail,
  playerUsername: string | undefined,
  markedX: number | undefined,
  markedY: number | undefined,
): string {
  if (markedX !== undefined && markedY !== undefined && cell.x === markedX && cell.y === markedY) {
    return '*';
  }
  if (cell.occupant !== null) {
    return cell.occupant.ownerUsername === playerUsername ? '@' : 'X';
  }
  return TERRAIN_CHAR[cell.terrain] ?? cell.terrain.charAt(0);
}

/**
 * Print a single row of the ASCII map. All cells must share the same
 * y-coordinate. `playerUsername` identifies the player's own cities ('`@`').
 * `markedX`/`markedY` mark a specific cell with '`*`'.
 */
export function printMapRow(
  cells: CellDetail[],
  playerUsername?: string,
  markedX?: number,
  markedY?: number,
): void {
  const line = cells
    .slice()
    .sort((a, b) => a.x - b.x)
    .map((c) => terrainChar(c, playerUsername, markedX, markedY))
    .join('');
  console.log(line);
}

// ---------------------------------------------------------------------------
// printBattleReport
// ---------------------------------------------------------------------------

function outcomeLabel(outcome: BattleReport['outcome']): string {
  switch (outcome) {
    case 'attacker_victory':
      return 'ATTACKER VICTORY';
    case 'defender_victory':
      return 'DEFENDER VICTORY';
    case 'draw':
      return 'DRAW';
    case 'retreat':
      return 'RETREAT';
  }
}

function fmtCasualties(casualties: Record<string, number>): string {
  const entries = Object.entries(casualties).filter(([, n]) => n > 0);
  if (entries.length === 0) return '(none lost)';
  const total = entries.reduce((s, [, n]) => s + n, 0);
  return entries.map(([u, n]) => `${u}: ${n}`).join('  ') + `  (total: ${total})`;
}

export function printBattleReport(battle: BattleReport): void {
  console.log(DIVIDER);
  console.log(`BATTLE REPORT — ${battle.resolvedAt}`);
  console.log(
    `Attacker: ${battle.attackerUsername}  vs  Defender: ${battle.defenderUsername ?? '(barbarian)'}`,
  );
  console.log(`Location: (${battle.targetX}, ${battle.targetY})`);
  console.log(`Outcome:  ${outcomeLabel(battle.outcome)} (${battle.roundsFought} rounds)`);
  console.log(DIVIDER);

  for (const round of battle.rounds) {
    console.log(`\nRound ${round.roundNum}:`);
    for (const ev of round.events) {
      console.log(
        `  [${ev.phase.toUpperCase()}] ${ev.actor} (${ev.actorSide}) → ${ev.target} (${ev.targetSide})`,
      );
      console.log(
        `          raw: ${ev.rawDamage}  mitigated: ${ev.mitigatedDamage}  killed: ${ev.targetKilled}  remaining: ${ev.targetRemaining}`,
      );
    }
  }

  console.log('\nCasualties:');
  console.log(`  Attacker — ${fmtCasualties(battle.totalCasualties.attacker)}`);
  console.log(`  Defender — ${fmtCasualties(battle.totalCasualties.defender)}`);

  const { loot } = battle;
  console.log('\nLoot Captured:');
  console.log(
    `  Food: ${Math.round(loot.food).toLocaleString('en-US')}` +
      `  Wood: ${Math.round(loot.wood).toLocaleString('en-US')}` +
      `  Stone: ${Math.round(loot.stone).toLocaleString('en-US')}` +
      `  Iron: ${Math.round(loot.iron).toLocaleString('en-US')}` +
      `  Gold: ${Math.round(loot.gold).toLocaleString('en-US')}`,
  );
  console.log(DIVIDER);
}
