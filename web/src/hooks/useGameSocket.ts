/**
 * useGameSocket — establishes the Socket.IO connection for the authenticated session.
 *
 * Responsibilities:
 *   - Connects to the game server using the JWT access token.
 *   - Bridges WebSocket events → Zustand game store (tick, notifications).
 *   - Bridges WebSocket events → TanStack Query cache invalidation.
 *   - Disconnects cleanly on unmount.
 *
 * Graceful degradation: TanStack Query's refetchInterval continues HTTP
 * polling when the WebSocket is disconnected, so no game state is lost.
 *
 * Usage: call once inside a component that is always mounted when the player
 * is authenticated (e.g., AppLayout).
 */

import { useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth.store';
import { useGameStore } from '@/store/game.store';

// Server URL: in dev, Vite proxies WS connections the same way it proxies HTTP.
// In production, the app is served from the same origin as the API.
const SERVER_URL = import.meta.env.VITE_API_URL ?? '';

export function useGameSocket(): void {
  const queryClient = useQueryClient();
  const token = useAuthStore((s) => s.accessToken);
  const { setWsConnected, setCurrentTick, addNotification } = useGameStore();
  const currentTick = useGameStore((s) => s.currentTick);

  useEffect(() => {
    if (!token) return;

    const socket: Socket = io(SERVER_URL, {
      auth: { token },
      transports: ['websocket'],
    });

    socket.on('connect', () => {
      setWsConnected(true);
      // Re-fetch all stale data when we (re)connect.
      void queryClient.invalidateQueries();
    });

    socket.on('disconnect', () => {
      setWsConnected(false);
    });

    socket.on('connect_error', () => {
      setWsConnected(false);
    });

    socket.on('tick', (data: { tick: number }) => {
      setCurrentTick(data.tick);
    });

    socket.on(
      'build.complete',
      (data: { buildingType: string; newLevel: number; cityId: string }) => {
        void queryClient.invalidateQueries({ queryKey: ['queue', data.cityId] });
        void queryClient.invalidateQueries({ queryKey: ['buildings', data.cityId] });
        void queryClient.invalidateQueries({ queryKey: ['resources', data.cityId] });
        addNotification({
          type: 'build_complete',
          message: `${data.buildingType} reached level ${data.newLevel}`,
          tick: currentTick ?? 0,
        });
      },
    );

    socket.on(
      'research.complete',
      (data: { researchType: string; newLevel: number; cityId: string }) => {
        void queryClient.invalidateQueries({ queryKey: ['research', data.cityId] });
        void queryClient.invalidateQueries({ queryKey: ['queue', data.cityId] });
        addNotification({
          type: 'research_complete',
          message: `${data.researchType} reached level ${data.newLevel}`,
          tick: currentTick ?? 0,
        });
      },
    );

    socket.on(
      'battle.report',
      (data: { marchId: string; battleId: string; cityId: string }) => {
        void queryClient.invalidateQueries({ queryKey: ['marches', data.cityId] });
        void queryClient.invalidateQueries({ queryKey: ['battles', data.cityId] });
        void queryClient.invalidateQueries({ queryKey: ['army', data.cityId] });
        addNotification({
          type: 'battle_report',
          message: `Battle report available — ID ${data.battleId}`,
          tick: currentTick ?? 0,
        });
      },
    );

    socket.on(
      'march_returned',
      (data: { marchId: string; cityId: string }) => {
        void queryClient.invalidateQueries({ queryKey: ['army', data.cityId] });
        void queryClient.invalidateQueries({ queryKey: ['resources', data.cityId] });
        addNotification({
          type: 'march_returned',
          message: `March ${data.marchId} has returned`,
          tick: currentTick ?? 0,
        });
      },
    );

    return () => {
      socket.disconnect();
    };
    // Reconnect only when the token changes (login/logout).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
}
