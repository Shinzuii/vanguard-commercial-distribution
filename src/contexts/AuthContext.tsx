import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

export type Role = 'admin' | 'analyst' | 'viewer';
export interface Profile { id: string; email: string; full_name: string | null; role: Role; is_active: boolean }

interface AuthState {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  recovering: boolean;
  isAdmin: boolean;
  canReview: boolean;   // admin or analyst
  canExport: boolean;   // admin or analyst
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearRecovery: () => void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);

  const loadProfile = useCallback(async (uid: string | undefined) => {
    if (!uid) { setProfile(null); return; }
    const { data } = await supabase.from('profiles').select('id,email,full_name,role,is_active').eq('id', uid).maybeSingle();
    setProfile((data as Profile | null) ?? null);
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      await loadProfile(data.session?.user.id);
      if (active) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (event === 'SIGNED_OUT') { setProfile(null); qc.clear(); }
      // Defer: calling supabase from inside this callback can deadlock the auth client.
      if (s) setTimeout(() => { void loadProfile(s.user.id); }, 0);
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, [loadProfile, qc]);

  const value = useMemo<AuthState>(() => {
    const role = profile?.is_active ? profile.role : null;
    return {
      loading, session, profile, recovering,
      isAdmin: role === 'admin',
      canReview: role === 'admin' || role === 'analyst',
      canExport: role === 'admin' || role === 'analyst',
      signOut: async () => { await supabase.auth.signOut(); },
      refreshProfile: () => loadProfile(session?.user.id),
      clearRecovery: () => setRecovering(false),
    };
  }, [loading, session, profile, recovering, loadProfile]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
};
