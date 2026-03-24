/**
 * TanStack Query hooks for all game API domains.
 *
 * Each hook wraps a single API call with appropriate cache settings.
 * Cache invalidation is triggered by WebSocket events in useGameSocket.
 *
 * Query key conventions:
 *   ['resources', cityId]
 *   ['queue',     cityId]
 *   ['buildings', cityId]
 *   ['research',  cityId]
 *   ['map',       x1, y1, x2, y2]
 *   ['cell',      x, y]
 *   ['army',      cityId]
 *   ['marches',   cityId]
 *   ['battles',   cityId, params]
 *   ['battle',    battleId]
 */

import { useQuery } from '@tanstack/react-query';
import { apiClient, type BattleListParams } from '@/api/client';

// ---------------------------------------------------------------------------
// Resources — polls every 5 s; always stale so background refetch runs
// ---------------------------------------------------------------------------

export function useResources(cityId: string) {
  return useQuery({
    queryKey: ['resources', cityId],
    queryFn: () => apiClient.getResources(cityId),
    refetchInterval: 5_000,
    staleTime: 0,
    enabled: !!cityId,
  });
}

// ---------------------------------------------------------------------------
// Queue — polls every 1 s for countdown accuracy
// ---------------------------------------------------------------------------

export function useQueue(cityId: string) {
  return useQuery({
    queryKey: ['queue', cityId],
    queryFn: () => apiClient.getQueue(cityId),
    refetchInterval: 1_000,
    staleTime: 0,
    enabled: !!cityId,
  });
}

// ---------------------------------------------------------------------------
// Buildings — polls every 30 s; building levels rarely change
// ---------------------------------------------------------------------------

export function useBuildings(cityId: string) {
  return useQuery({
    queryKey: ['buildings', cityId],
    queryFn: () => apiClient.getBuildings(cityId),
    refetchInterval: 30_000,
    enabled: !!cityId,
  });
}

// ---------------------------------------------------------------------------
// Research — polls every 30 s
// ---------------------------------------------------------------------------

export function useResearch(cityId: string) {
  return useQuery({
    queryKey: ['research', cityId],
    queryFn: () => apiClient.getResearch(cityId),
    refetchInterval: 30_000,
    enabled: !!cityId,
  });
}

// ---------------------------------------------------------------------------
// Map viewport — polls every 10 s; staleTime 5 s matches server Redis TTL
// ---------------------------------------------------------------------------

export function useMap(x1: number, y1: number, x2: number, y2: number) {
  return useQuery({
    queryKey: ['map', x1, y1, x2, y2],
    queryFn: () => apiClient.getMapView(x1, y1, x2, y2),
    refetchInterval: 10_000,
    staleTime: 5_000,
  });
}

// ---------------------------------------------------------------------------
// Single cell — on-demand (no interval); fetched when user clicks a cell
// ---------------------------------------------------------------------------

export function useCell(x: number, y: number) {
  return useQuery({
    queryKey: ['cell', x, y],
    queryFn: () => apiClient.getCell(x, y),
    refetchInterval: false,
    staleTime: 5_000,
  });
}

// ---------------------------------------------------------------------------
// Army — polls every 30 s
// ---------------------------------------------------------------------------

export function useArmy(cityId: string) {
  return useQuery({
    queryKey: ['army', cityId],
    queryFn: () => apiClient.getArmy(cityId),
    refetchInterval: 30_000,
    enabled: !!cityId,
  });
}

// ---------------------------------------------------------------------------
// Marches — polls every 5 s (active countdowns)
// ---------------------------------------------------------------------------

export function useMarches(cityId: string) {
  return useQuery({
    queryKey: ['marches', cityId],
    queryFn: () => apiClient.getMarches(cityId),
    refetchInterval: 5_000,
    enabled: !!cityId,
  });
}

// ---------------------------------------------------------------------------
// Battle list for a city — polls every 60 s
// ---------------------------------------------------------------------------

export function useBattles(cityId: string, params: BattleListParams = {}) {
  return useQuery({
    queryKey: ['battles', cityId, params],
    queryFn: () => apiClient.getCityBattles(cityId, params),
    refetchInterval: 60_000,
    enabled: !!cityId,
  });
}

// ---------------------------------------------------------------------------
// Single battle report — immutable after creation; never refetches
// ---------------------------------------------------------------------------

export function useBattle(battleId: string) {
  return useQuery({
    queryKey: ['battle', battleId],
    queryFn: () => apiClient.getBattle(battleId),
    refetchInterval: false,
    staleTime: Infinity,
    enabled: !!battleId,
  });
}

// ---------------------------------------------------------------------------
// Cities — fetched once after login; staleTime Infinity (cities rarely change)
// ---------------------------------------------------------------------------

export function useCities() {
  return useQuery({
    queryKey: ['cities'],
    queryFn: () => apiClient.getMyCities(),
    staleTime: Infinity,
  });
}
