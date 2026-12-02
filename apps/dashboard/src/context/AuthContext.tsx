import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { CounselorRow } from '@msaada/shared';
import { isSupabaseConfigured, supabase } from '../lib/supabase.js';

interface AuthContextValue {
  session: Session | null;
  counselor: CounselorRow | null;
  loading: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [counselor, setCounselor] = useState<CounselorRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  async function loadCounselorProfile(userId: string) {
    const res = await supabase
      .from('counselors')
      .select('*')
      .eq('user_id', userId)
      .eq('active', true)
      .returns<CounselorRow[]>()
      .maybeSingle();

    if (res.error) {
      setAuthError('Unable to verify your counsellor profile. Please try again.');
      setCounselor(null);
      return;
    }

    if (!res.data) {
      setAuthError('Your account is inactive or not registered as an MSaada counsellor.');
      setCounselor(null);
      await supabase.auth.signOut();
      return;
    }

    setAuthError(null);
    setCounselor(res.data);
  }

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session?.user) {
        void loadCounselorProfile(data.session.user.id).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) {
        void loadCounselorProfile(nextSession.user.id);
      } else {
        setCounselor(null);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signIn(email: string, password: string) {
    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setAuthError(error.message);
      return;
    }
    if (data.user) {
      await loadCounselorProfile(data.user.id);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    setCounselor(null);
    setSession(null);
  }

  return (
    <AuthContext.Provider value={{ session, counselor, loading, authError, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
