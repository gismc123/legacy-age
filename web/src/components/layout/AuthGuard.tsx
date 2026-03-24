/**
 * AuthGuard — wraps all protected routes.
 *
 * Algorithm (runs on every render):
 *   1. Read accessToken from the auth store.
 *   2. If null → redirect to /login, preserving current path in state.from.
 *   3. Otherwise → render <Outlet /> (child routes).
 *
 * After login, the LoginPage redirects back to state.from if present.
 */

import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/store/auth.store';

export function AuthGuard() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const location = useLocation();

  if (!accessToken) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}
