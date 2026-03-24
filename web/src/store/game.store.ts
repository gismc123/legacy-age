/**
 * Zustand game state store.
 *
 * Holds real-time game state pushed via WebSocket: the current server tick,
 * WebSocket connection status, and the in-session notification feed.
 *
 * Notifications are NOT persisted — they reset on page refresh by design.
 * Resource/building data is managed by TanStack Query (see hooks/).
 */

import { create } from 'zustand';

export type NotificationType =
  | 'build_complete'
  | 'research_complete'
  | 'battle_report'
  | 'march_returned';

export interface Notification {
  id: string;
  type: NotificationType;
  message: string;
  tick: number;
  seenAt: Date | null;
}

interface GameState {
  /** Current server tick, updated by the 'tick' WebSocket event */
  currentTick: number | null;
  /** Whether the Socket.IO connection is active */
  wsConnected: boolean;
  /** In-session notification feed (not persisted) */
  notifications: Notification[];
  /** ID of the currently selected city (null until cities are loaded) */
  activeCityId: string | null;

  setCurrentTick: (tick: number) => void;
  setWsConnected: (connected: boolean) => void;
  addNotification: (notification: Omit<Notification, 'id' | 'seenAt'>) => void;
  markNotificationSeen: (id: string) => void;
  clearNotifications: () => void;
  setActiveCityId: (id: string) => void;
}

export const useGameStore = create<GameState>()((set) => ({
  currentTick: null,
  wsConnected: false,
  notifications: [],
  activeCityId: null,

  setCurrentTick(tick) {
    set({ currentTick: tick });
  },

  setWsConnected(connected) {
    set({ wsConnected: connected });
  },

  addNotification(notification) {
    const entry: Notification = { ...notification, id: crypto.randomUUID(), seenAt: null };
    set((s) => ({ notifications: [entry, ...s.notifications] }));
  },

  markNotificationSeen(id) {
    set((s) => ({
      notifications: s.notifications.map((n) =>
        n.id === id ? { ...n, seenAt: new Date() } : n,
      ),
    }));
  },

  clearNotifications() {
    set({ notifications: [] });
  },

  setActiveCityId(id) {
    set({ activeCityId: id });
  },
}));
