import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell, type RealtimeStatus } from './components/AppShell.js';
import { LoadingSkeleton } from './components/ui.js';
import { AuthProvider, useAuth } from './context/AuthContext.js';
import { playSoftChime, showBrowserNotification } from './lib/notify.js';
import { isSupabaseConfigured, supabase } from './lib/supabase.js';
import { ContentManagerPage } from './pages/ContentManagerPage.js';
import { InboxPage } from './pages/InboxPage.js';
import { InsightsPage } from './pages/InsightsPage.js';
import { LoginPage } from './pages/LoginPage.js';
import { SettingsPage } from './pages/SettingsPage.js';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: 1,
    },
  },
});

function AuthenticatedWorkspace() {
  const { session, counselor, loading } = useAuth();
  const qc = useQueryClient();
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('live');
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    return typeof window !== 'undefined' && localStorage.getItem('msaada-notify') === 'on';
  });

  function toggleNotifications() {
    setNotificationsEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('msaada-notify', next ? 'on' : 'off');
      if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
        void Notification.requestPermission();
      }
      return next;
    });
  }

  useEffect(() => {
    if (!session || !counselor || !isSupabaseConfigured) return;

    const channel = supabase
      .channel('msaada-inbox-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations' },
        (payload) => {
          void qc.invalidateQueries({ queryKey: ['counselor_conversations'] });

          if (notificationsEnabled && payload.eventType === 'UPDATE') {
            const nextRow = payload.new as {
              status?: string;
              session_code?: string;
              risk_flag?: boolean;
            };
            const oldRow = payload.old as { status?: string };
            if (nextRow.status === 'WAITING_HUMAN' && oldRow.status !== 'WAITING_HUMAN') {
              playSoftChime();
              const label = nextRow.session_code
                ? `User #${nextRow.session_code.slice(3)}`
                : 'A user';
              const prefix = nextRow.risk_flag ? 'Priority referral: ' : 'New waiting chat: ';
              showBrowserNotification('MSaada Inbox', `${prefix}${label} is waiting.`);
            }
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const row = payload.new as { conversation_id?: string };
          if (row.conversation_id) {
            void qc.invalidateQueries({ queryKey: ['messages', row.conversation_id] });
          }
          void qc.invalidateQueries({ queryKey: ['counselor_conversations'] });
        },
      )
      .subscribe((status) => {
        const state = String(status);
        if (state === 'SUBSCRIBED') {
          setRealtimeStatus('live');
        } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') {
          setRealtimeStatus('reconnecting');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [session, counselor, notificationsEnabled, qc]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg">
        <div className="w-full max-w-md">
          <LoadingSkeleton rows={3} />
        </div>
      </div>
    );
  }

  if (!session || !counselor) {
    return <LoginPage />;
  }

  const isCoordinator = counselor.role === 'coordinator' || counselor.role === 'admin';
  const isAdmin = counselor.role === 'admin';

  return (
    <AppShell
      realtimeStatus={realtimeStatus}
      notificationsEnabled={notificationsEnabled}
      onToggleNotifications={toggleNotifications}
    >
      <Routes>
        <Route path="/" element={<InboxPage />} />
        {isCoordinator && <Route path="/content" element={<ContentManagerPage />} />}
        {isCoordinator && <Route path="/insights" element={<InsightsPage />} />}
        {isAdmin && <Route path="/settings" element={<SettingsPage />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <AuthenticatedWorkspace />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
