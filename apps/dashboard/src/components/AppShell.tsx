import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  BellOff,
  BookOpen,
  Inbox,
  LogOut,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.js';
import { Button, cn } from './ui.js';

export type RealtimeStatus = 'live' | 'reconnecting' | 'disconnected';

interface AppShellProps {
  children: ReactNode;
  realtimeStatus: RealtimeStatus;
  notificationsEnabled: boolean;
  onToggleNotifications: () => void;
}

export function AppShell({
  children,
  realtimeStatus,
  notificationsEnabled,
  onToggleNotifications,
}: AppShellProps) {
  const { counselor, signOut } = useAuth();
  const location = useLocation();
  const [dark, setDark] = useState(() => {
    return typeof window !== 'undefined' && localStorage.getItem('msaada-theme') === 'dark';
  });

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    localStorage.setItem('msaada-theme', dark ? 'dark' : 'light');
  }, [dark]);

  const isCoordinator = counselor?.role === 'coordinator' || counselor?.role === 'admin';
  const isAdmin = counselor?.role === 'admin';

  const navItems = [
    { to: '/', label: 'Inbox', icon: Inbox, show: true },
    { to: '/content', label: 'Content', icon: BookOpen, show: isCoordinator },
    { to: '/insights', label: 'Insights', icon: BarChart3, show: isCoordinator },
    { to: '/settings', label: 'Settings', icon: Settings, show: isAdmin },
  ].filter((item) => item.show);

  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="leading-tight">
                <span className="block text-base font-semibold tracking-tight">MSaada</span>
                <span className="block text-xs text-muted">Counsellor space</span>
              </div>
            </Link>

            <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                      active
                        ? 'bg-active-bg text-active-fg'
                        : 'text-muted hover:bg-surface-muted hover:text-ink',
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {/* Realtime indicator */}
            <div
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
                realtimeStatus === 'live'
                  ? 'bg-active-bg text-active-fg'
                  : 'bg-waiting-bg text-waiting-fg',
              )}
              role="status"
              aria-live="polite"
            >
              {realtimeStatus === 'live' ? (
                <>
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Live</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reconnecting…</span>
                </>
              )}
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onToggleNotifications}
              aria-label={
                notificationsEnabled ? 'Disable new chat alerts' : 'Enable new chat alerts'
              }
              title={notificationsEnabled ? 'Alerts on' : 'Alerts off'}
            >
              {notificationsEnabled ? (
                <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
              ) : (
                <BellOff className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {notificationsEnabled ? 'Alerts on' : 'Alerts off'}
              </span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDark((d) => !d)}
              aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {dark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>

            <div className="hidden items-center gap-2 border-l border-border pl-3 sm:flex">
              <span className="text-sm font-medium">{counselor?.display_name}</span>
              <span className="rounded bg-surface-muted px-2 py-0.5 text-xs capitalize text-muted">
                {counselor?.role}
              </span>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void signOut()}
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>

        {/* Mobile sub-nav */}
        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-1 overflow-x-auto border-t border-border px-4 py-1.5 md:hidden"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium',
                  active ? 'bg-active-bg text-active-fg' : 'text-muted',
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      {realtimeStatus !== 'live' && (
        <div
          role="alert"
          className="border-b border-waiting-fg/20 bg-waiting-bg px-4 py-2 text-center text-sm font-medium text-waiting-fg"
        >
          Live connection interrupted. Trying to reconnect automatically—refresh if updates pause.
        </div>
      )}

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col">{children}</main>
    </div>
  );
}
