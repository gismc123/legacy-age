/**
 * Typed response interfaces for the Legacy Age API.
 *
 * Mirrors client/src/types/api.ts — maintained separately to enforce that the
 * web UI communicates with the server over HTTP only (no shared server code).
 *
 * All values are post-envelope: shapes of `data` after the
 * { ok, data, meta } wrapper is unwrapped by the fetch client.
 */

// ---------------------------------------------------------------------------
// Shared primitives
// ---------------------------------------------------------------------------

export interface ResourceSet {
  food: number;
  wood: number;
  stone: number;
  iron: number;
  gold: number;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

// ---------------------------------------------------------------------------
// Players / Cities
// ---------------------------------------------------------------------------

export interface PlayerMe {
  id: string;
  username: string;
  email: string;
  createdAt: string;
}

export interface CityListItem {
  id: string;
  name: string;
  coordX: number;
  coordY: number;
  isCapital: boolean;
}

export interface CityDetail {
  id: string;
  name: string;
  coordX: number;
  coordY: number;
  isCapital: boolean;
}

export interface ResourcesResponse extends ResourceSet {
  perTick: ResourceSet;
}

// ---------------------------------------------------------------------------
// Queues
// ---------------------------------------------------------------------------

export interface QueueItem {
  queueItemId: string;
  buildingType?: string;
  researchType?: string;
  targetLevel: number;
  ticksTotal: number;
  ticksRemaining: number;
  progressPct: number;
  estimatedCompletionAt: string;
}

export interface CityQueue {
  build: QueueItem | null;
  research: QueueItem | null;
}

export interface TrainingQueueItem {
  queueItemId: string;
  unitSlug: string;
  count: number;
  ticksTotal: number;
  ticksRemaining: number;
  progressPct: number;
  estimatedCompletionAt: string;
}

export interface TrainingQueueResponse {
  training: TrainingQueueItem | null;
}

export interface CancelResult {
  refunded: ResourceSet;
}

export interface ResearchLevelItem {
  slug: string;
  label: string;
  level: number;
  maxLevel: number;
  nextLevelCost?: ResourceSet;
  nextLevelDurationTicks?: number;
}

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------

export interface BuildingInfo {
  id: string;
  buildingType: string;
  level: number;
  maxLevel: number;
  nextLevelCost?: ResourceSet;
  nextLevelDurationTicks?: number;
}

// ---------------------------------------------------------------------------
// Map
// ---------------------------------------------------------------------------

export interface ResourceBonus {
  type: string;
  pct: number;
}

export interface CellOccupant {
  cityId: string;
  cityName: string;
  ownerUsername: string;
}

export interface BarbarianCamp {
  level: number;
  garrison: Record<string, number>;
  loot: ResourceSet;
}

export interface CellDetail {
  x: number;
  y: number;
  terrain: string;
  isBuildable: boolean;
  resourceBonus: ResourceBonus | null;
  occupant: CellOccupant | null;
  barbarianCamp?: BarbarianCamp;
}

export interface MapSearchResult {
  x: number;
  y: number;
}

// ---------------------------------------------------------------------------
// Military — Marches
// ---------------------------------------------------------------------------

export interface MarchDetail {
  id: string;
  targetX: number;
  targetY: number;
  ticksRemaining: number;
  ticksTotal: number;
  autoRetreat: boolean;
  phase: 'outgoing' | 'returning' | 'completed';
  units: Record<string, number>;
  loot: ResourceSet;
  battleId?: string;
}

// ---------------------------------------------------------------------------
// Battles
// ---------------------------------------------------------------------------

export interface BattleEvent {
  actor: string;
  actorSide: 'attacker' | 'defender';
  phase: 'range' | 'melee';
  target: string;
  targetSide: 'attacker' | 'defender';
  rawDamage: number;
  mitigatedDamage: number;
  targetKilled: number;
  targetRemaining: number;
}

export interface BattleRound {
  roundNum: number;
  events: BattleEvent[];
  casualtiesAttacker: Record<string, number>;
  casualtiesDefender: Record<string, number>;
}

export interface BattleReport {
  battleId: string;
  attackerUsername: string;
  defenderUsername: string | null;
  targetX: number;
  targetY: number;
  outcome: 'attacker_victory' | 'defender_victory' | 'draw' | 'retreat';
  roundsFought: number;
  loot: ResourceSet;
  rounds: BattleRound[];
  totalCasualties: {
    attacker: Record<string, number>;
    defender: Record<string, number>;
  };
  resolvedAt: string;
}

export interface BattleListResponse {
  items: BattleReport[];
  total: number;
  page: number;
  limit: number;
}
