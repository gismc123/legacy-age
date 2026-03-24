/**
 * Zustand auth store.
 *
 * Manages access/refresh tokens, player identity, and the token refresh cycle.
 * Persists to localStorage so tokens survive page reloads and new tabs.
 * Key: 'legacy-auth'
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { apiRefresh } from '@/api/client';

interface AuthState {
  /** JWT access token — null when logged out */
  accessToken: string | null;
  /** Opaque refresh token — null when logged out */
  refreshToken: string | null;
  /** Authenticated player's username */
  username: string | null;
  /** Player's active city ID (set after login via /v1/me/cities) */
  cityId: string | null;
  /** Whether a refresh is currently in flight */
  refreshing: boolean;

  /** Store tokens after a successful login */
  setTokens: (accessToken: string, refreshToken: string, username: string) => void;
  /** Set the active city ID */
  setCityId: (cityId: string) => void;
  /** Attempt a silent token refresh. Returns true if successful. */
  refresh: () => Promise<boolean>;
  /** Clear all auth state — AuthGuard redirects to /login on next render */
  logout: () => void;
  /** Returns the current access token */
  getAccessToken: () => string | null;
  /** True when the user has a non-null access token */
  isAuthenticated: () => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      refreshToken: null,
      username: null,
      cityId: null,
      refreshing: false,

      setTokens(accessToken, refreshToken, username) {
        set({ accessToken, refreshToken, username });
      },

      setCityId(cityId) {
        set({ cityId });
      },

      async refresh(): Promise<boolean> {
        const { refreshToken, refreshing } = get();
        if (refreshing || !refreshToken) return false;

        set({ refreshing: true });
        try {
          const tokens = await apiRefresh(refreshToken);
          set({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, refreshing: false });
          return true;
        } catch {
          set({ accessToken: null, refreshToken: null, refreshing: false });
          return false;
        }
      },

      logout() {
        set({ accessToken: null, refreshToken: null, username: null, cityId: null, refreshing: false });
      },

      getAccessToken() {
        return get().accessToken;
      },

      isAuthenticated() {
        return get().accessToken !== null;
      },
    }),
    {
      name: 'legacy-auth',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        username: state.username,
        cityId: state.cityId,
      }),
    },
  ),
);
