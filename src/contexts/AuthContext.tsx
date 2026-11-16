import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

interface AuthState {
  loading: boolean;
  session: Session | null;
  email: string | null;
  recovering: boolean;
  signOut: () => Promise<void>;
  clearRecovery: () => void;
}

const Ctx = createContext<AuthState | null>(null);

/** Supabase Auth only. Access to data is decided by the existing RLS policies, not by this app. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => { if (active) { setSession(data.session); setLoading(false); } });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (event === 'SIGNED_OUT') qc.clear();
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, [qc]);

  const value = useMemo<AuthState>(() => ({
    loading, session, recovering, email: session?.user.email ?? null,
    signOut: async () => { await supabase.auth.signOut(); },
    clearRecovery: () => setRecovering(false),
  }), [loading, session, recovering]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
};
