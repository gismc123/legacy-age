import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Map,
  ListOrdered,
  Sword,
  ScrollText,
  Settings,
  LogOut,
  Bell,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';
import { useGameStore } from '@/store/game.store';
import { apiLogout } from '@/api/client';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/map', label: 'Map', icon: Map },
  { to: '/queue', label: 'Queue', icon: ListOrdered },
  { to: '/army', label: 'Army', icon: Sword },
  { to: '/battles', label: 'Battles', icon: ScrollText },
  { to: '/settings', label: 'Settings', icon: Settings },
] as const;

const NOTIFICATION_TYPE_LABELS: Record<string, string> = {
  build_complete: 'Build',
  research_complete: 'Research',
  battle_report: 'Battle',
  march_returned: 'March',
};

function NotificationBadge() {
  const notifications = useGameStore((s) => s.notifications);
  const markSeen = useGameStore((s) => s.markNotificationSeen);
  const clearNotifications = useGameStore((s) => s.clearNotifications);
  const [open, setOpen] = useState(false);

  const unread = notifications.filter((n) => !n.seenAt).length;
  const recent = notifications.slice(0, 8);

  function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      recent.forEach((n) => { if (!n.seenAt) markSeen(n.id); });
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleToggle}
        className={cn(
          'flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
          open
            ? 'bg-[var(--color-muted)] text-[var(--color-foreground)]'
            : 'text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)]',
        )}
      >
        <div className="relative">
          <Bell className="h-4 w-4 shrink-0" />
          {unread > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[var(--color-destructive)] text-[9px] font-bold text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </div>
        Notifications
      </button>

      {open && (
        <div className="absolute bottom-full left-0 z-50 mb-1 w-72 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] shadow-xl">
          <div className="flex items-center justify-between border-b border-[var(--color-border)] px-3 py-2">
            <span className="text-xs font-semibold text-[var(--color-muted-foreground)]">Notifications</span>
            {recent.length > 0 && (
              <button
                type="button"
                onClick={() => { clearNotifications(); }}
                className="text-[10px] text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)] transition-colors"
              >
                Clear All
              </button>
            )}
          </div>
          {recent.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-[var(--color-muted-foreground)]">
              No new notifications
            </div>
          ) : (
            <ul>
              {recent.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => { markSeen(n.id); }}
                    className={cn(
                      'flex w-full items-start gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--color-muted)]',
                      !n.seenAt && 'bg-[var(--color-primary)]/10',
                    )}
                  >
                    <span className="mt-0.5 shrink-0 rounded bg-[var(--color-muted)] px-1 py-0.5 text-[10px] font-semibold text-[var(--color-muted-foreground)]">
                      {NOTIFICATION_TYPE_LABELS[n.type] ?? n.type}
                    </span>
                    <span className="text-[var(--color-foreground)]">{n.message}</span>
                    {!n.seenAt && (
                      <span className="ml-auto shrink-0 h-1.5 w-1.5 rounded-full bg-[var(--color-primary)]" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function Sidebar() {
  const logout = useAuthStore((s) => s.logout);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const navigate = useNavigate();

  function handleLogout() {
    if (refreshToken) {
      apiLogout(refreshToken);
    }
    logout();
    void navigate('/login');
  }

  return (
    <aside className="flex h-screen w-56 flex-col border-r border-[var(--color-border)] bg-[var(--color-card)]">
      {/* Logo */}
      <div className="flex h-14 items-center gap-2 border-b border-[var(--color-border)] px-4">
        <span className="text-lg font-bold tracking-tight text-[var(--color-foreground)]">
          Legacy Age
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 p-2">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)]'
                  : 'text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)]',
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Notifications */}
      <div className="border-t border-[var(--color-border)] p-2">
        <NotificationBadge />
      </div>

      {/* Logout */}
      <div className="border-t border-[var(--color-border)] p-2">
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-[var(--color-muted-foreground)] transition-colors hover:bg-[var(--color-destructive)] hover:text-white"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          Logout
        </button>
      </div>
    </aside>
  );
}
