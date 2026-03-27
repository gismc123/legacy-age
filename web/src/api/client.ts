/**
 * Fetch wrapper for the Legacy Age REST API.
 *
 * Mirrors the design of client/src/api-client.ts (headless client) but is
 * adapted for the browser environment:
 *   - Reads the access token from the auth store (Zustand)
 *   - Automatically refreshes the token on 401 responses
 *   - Unwraps the { ok, data, meta } response envelope
 *   - Throws ApiError on non-ok responses
 *
 * Base URL: during development, Vite proxies /v1/* to localhost:3000.
 *           In production, NestJS serves both API and static files on the same origin.
 */

import { useAuthStore } from '@/store/auth.store';
import type {
  PlayerMe,
  CityListItem,
  ResourcesResponse,
  CityQueue,
  BuildingInfo,
  ResearchLevelItem,
  CellDetail,
  MarchDetail,
  BattleReport,
  BattleListResponse,
  CancelResult,
  TrainingQueueResponse,
  MapSearchResult,
} from '@/types/api';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface Envelope<T> {
  ok: boolean;
  data: T;
  meta?: Record<string, unknown>;
}

const BASE = '/v1';

async function request<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const store = useAuthStore.getState();
  const token = store.accessToken;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  const res = await fetch(`${BASE}${path}`, { ...init, headers });

  // Attempt token refresh on 401
  if (res.status === 401 && token) {
    const refreshed = await store.refresh();
    if (refreshed) {
      const retryHeaders = {
        ...headers,
        Authorization: `Bearer ${useAuthStore.getState().accessToken}`,
      };
      const retry = await fetch(`${BASE}${path}`, {
        ...init,
        headers: retryHeaders,
      });
      return unwrap<T>(retry);
    }
    store.logout();
    throw new ApiError(401, 'UNAUTHORIZED', 'Session expired');
  }

  return unwrap<T>(res);
}

async function unwrap<T>(res: Response): Promise<T> {
  const body = (await res.json()) as Envelope<T>;
  if (!res.ok || !body.ok) {
    const err = body as unknown as { code?: string; message?: string };
    throw new ApiError(
      res.status,
      err.code ?? 'UNKNOWN',
      err.message ?? res.statusText,
    );
  }
  return body.data;
}

// ---------------------------------------------------------------------------
// Convenience methods
// ---------------------------------------------------------------------------

export const api = {
  get: <T>(path: string) => request<T>(path, { method: 'GET' }),

  post: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'POST',
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),

  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'PATCH',
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),

  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

// ---------------------------------------------------------------------------
// Auth-specific calls (no store dependency — used during login/refresh)
// ---------------------------------------------------------------------------

export function apiLogout(refreshToken: string): void {
  void fetch(`${BASE}/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
}

export async function apiLogin(
  username: string,
  password: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const body = (await res.json()) as Envelope<{
    accessToken: string;
    refreshToken: string;
  }>;
  if (!res.ok || !body.ok) {
    const err = body as unknown as { code?: string; message?: string };
    throw new ApiError(
      res.status,
      err.code ?? 'UNKNOWN',
      err.message ?? res.statusText,
    );
  }
  return body.data;
}

export interface RegisterResult {
  player: { id: string; username: string; email: string };
  city: { id: string; name: string; coordX: number; coordY: number; isCapital: boolean };
}

export async function apiRegister(
  username: string,
  email: string,
  password: string,
  cityName?: string,
): Promise<RegisterResult> {
  const res = await fetch(`${BASE}/players`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email, password, ...(cityName ? { cityName } : {}) }),
  });
  const body = (await res.json()) as Envelope<RegisterResult>;
  if (!res.ok || !body.ok) {
    const err = body as unknown as { code?: string; message?: string };
    throw new ApiError(
      res.status,
      err.code ?? 'UNKNOWN',
      err.message ?? res.statusText,
    );
  }
  return body.data;
}

export async function apiRefresh(
  refreshToken: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  const res = await fetch(`${BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  const body = (await res.json()) as Envelope<{
    accessToken: string;
    refreshToken: string;
  }>;
  if (!res.ok || !body.ok) {
    const err = body as unknown as { code?: string; message?: string };
    throw new ApiError(
      res.status,
      err.code ?? 'UNKNOWN',
      err.message ?? res.statusText,
    );
  }
  return body.data;
}

// ---------------------------------------------------------------------------
// Domain API methods — used by TanStack Query hooks
// ---------------------------------------------------------------------------

export interface BattleListParams {
  page?: number;
  limit?: number;
  outcome?: 'attacker_victory' | 'defender_victory' | 'draw' | 'retreat';
}

export interface MarchRequest {
  targetX: number;
  targetY: number;
  units: Record<string, number>;
  autoRetreat: boolean;
}

export interface HospitalActiveQueue {
  id: string;
  unitSlug: string;
  count: number;
  ticksRemaining: number;
  ticksTotal: number;
  progressPct: number;
  estimatedCompletionAt: string;
  cost: { food: number; wood: number; stone: number; iron: number; gold: number };
}

export interface HospitalResponse {
  storageCap: number;
  wounded: Record<string, number>;
  totalWounded: number;
  activeQueue: HospitalActiveQueue | null;
}

export interface HealOrderResponse {
  queueItemId: string;
  unitSlug: string;
  count: number;
  ticksTotal: number;
  ticksRemaining: number;
  progressPct: number;
  estimatedCompletionAt: string;
  costDeducted: { food: number; wood: number; stone: number; iron: number; gold: number };
}

export interface TrainUnitsResponse {
  queueItemId: string;
  unitSlug: string;
  count: number;
  ticksTotal: number;
  ticksRemaining: number;
  progressPct: number;
  estimatedCompletionAt: string;
  costDeducted: { food: number; wood: number; iron: number };
}

export const apiClient = {
  // Auth / Player
  getMe: () => api.get<PlayerMe>('/players/me'),
  getMyCities: () => api.get<CityListItem[]>('/cities'),

  // Resources
  getResources: (cityId: string) =>
    api.get<ResourcesResponse>(`/cities/${cityId}/resources`),

  // Queue (build + research)
  getQueue: (cityId: string) => api.get<CityQueue>(`/cities/${cityId}/queue`),

  // Buildings
  getBuildings: (cityId: string) =>
    api.get<BuildingInfo[]>(`/cities/${cityId}/buildings`),

  // Research
  getResearch: (cityId: string) =>
    api.get<ResearchLevelItem[]>(`/cities/${cityId}/research`),

  // Map
  getMapView: (x1: number, y1: number, x2: number, y2: number) =>
    api.get<CellDetail[]>(`/map/view?x1=${x1}&y1=${y1}&x2=${x2}&y2=${y2}`),

  getCell: (x: number, y: number) =>
    api.get<CellDetail>(`/map/cell/${x}/${y}`),

  searchMap: (params: { cx: number; cy: number; terrain: string }) => {
    const qs = new URLSearchParams({ cx: String(params.cx), cy: String(params.cy) });
    if (params.terrain) qs.set('terrain', params.terrain);
    return api.get<MapSearchResult>(`/map/search?${qs.toString()}`);
  },

  // Army
  getArmy: (cityId: string) =>
    api.get<Record<string, number>>(`/cities/${cityId}/army`),

  // Marches
  getMarches: (cityId: string) =>
    api.get<MarchDetail[]>(`/cities/${cityId}/marches`),

  getMarch: (marchId: string) =>
    api.get<MarchDetail>(`/marches/${marchId}`),

  // Build queue mutations
  startBuild: (cityId: string, buildingType: string) =>
    api.post<CityQueue>(`/cities/${cityId}/build`, { buildingTypeSlug: buildingType }),
  cancelBuild: (cityId: string, queueItemId: string) =>
    api.delete<CancelResult>(`/cities/${cityId}/build/${queueItemId}`),

  // Research queue mutations
  startResearch: (cityId: string, researchType: string) =>
    api.post<CityQueue>(`/cities/${cityId}/research`, { researchTypeSlug: researchType }),
  cancelResearch: (cityId: string, queueItemId: string) =>
    api.delete<CancelResult>(`/cities/${cityId}/research/${queueItemId}`),

  // Training queue
  getTrainingQueue: (cityId: string) =>
    api.get<TrainingQueueResponse>(`/cities/${cityId}/train`),

  // Hospital
  getHospital: (cityId: string) =>
    api.get<HospitalResponse>(`/cities/${cityId}/hospital`),
  healUnits: (cityId: string, dto: { unitSlug: string; count: number }) =>
    api.post<HealOrderResponse>(`/cities/${cityId}/hospital`, dto),
  cancelHeal: (cityId: string, queueId: string) =>
    api.delete<{ refunded: { food: number; wood: number; stone: number; iron: number; gold: number }; cancelledAt: string }>(`/cities/${cityId}/hospital/${queueId}`),

  // Training mutations
  trainUnits: (cityId: string, dto: { unitSlug: string; count: number }) =>
    api.post<TrainUnitsResponse>(`/cities/${cityId}/train`, dto),

  // March mutations
  sendMarch: (cityId: string, body: MarchRequest) =>
    api.post<MarchDetail>(`/cities/${cityId}/march`, body),

  // Battles
  getCityBattles: (cityId: string, params: BattleListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.page !== undefined) qs.set('page', String(params.page));
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    if (params.outcome !== undefined) qs.set('outcome', params.outcome);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return api.get<BattleListResponse>(`/cities/${cityId}/battles${query}`);
  },

  getBattle: (battleId: string) =>
    api.get<BattleReport>(`/battles/${battleId}`),

  getMyBattles: (params: { page?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.page !== undefined) qs.set('page', String(params.page));
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return api.get<BattleListResponse>(`/players/me/battles${query}`);
  },

  // Profile settings
  updateProfile: (body: { email?: string; currentPassword?: string; newPassword?: string }) =>
    api.patch<{ id: string; username: string; email: string; created_at: string }>('/players/me', body),
};
