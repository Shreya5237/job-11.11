import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_TIMEZONE, type UserProfile } from '@jobs1111/shared-types';
import { isSupabaseConfigured, supabase } from '@/integrations/supabase/client';
import { createAppServices, type AppServices } from '@/services/container';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
}

interface AppContextValue {
  services: AppServices;
  user: AuthUser | null;
  profile: UserProfile | null;
  loadingAuth: boolean;
  isSupabaseMode: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<void>;
  signOut: () => Promise<void>;
  startLocalSession: (email: string, fullName: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const LOCAL_USER_KEY = 'jobs1111_local_user_v1';

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const forceLocal =
    typeof window !== 'undefined' && window.localStorage.getItem('jobs1111_force_local') === '1';
  const services = useMemo(() => createAppServices(forceLocal), [forceLocal]);
  const useCloudSupabase = isSupabaseConfigured && supabase !== null && !forceLocal;
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  const loadUserProfile = async (authUser: AuthUser) => {
    const prof = await services.profileService.getOrCreateProfile(
      authUser.id,
      authUser.email,
      authUser.fullName,
    );
    setProfile(prof);
  };

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        if (useCloudSupabase && supabase) {
          const { data } = await supabase.auth.getSession();
          if (data.session?.user && active) {
            const u: AuthUser = {
              id: data.session.user.id,
              email: data.session.user.email ?? '',
              fullName: (data.session.user.user_metadata?.full_name as string) ?? '',
            };
            setUser(u);
            await loadUserProfile(u);
          }
        } else {
          const saved = window.localStorage.getItem(LOCAL_USER_KEY);
          if (saved && active) {
            const u = JSON.parse(saved) as AuthUser;
            setUser(u);
            await loadUserProfile(u);
          }
        }
      } finally {
        if (active) setLoadingAuth(false);
      }
    }

    init();

    if (useCloudSupabase && supabase) {
      const { data: sub } = supabase.auth.onAuthStateChange(async (_event, session) => {
        if (!active) return;
        if (session?.user) {
          const u: AuthUser = {
            id: session.user.id,
            email: session.user.email ?? '',
            fullName: (session.user.user_metadata?.full_name as string) ?? '',
          };
          setUser(u);
          await loadUserProfile(u);
        } else {
          setUser(null);
          setProfile(null);
        }
      });
      return () => {
        active = false;
        sub.subscription.unsubscribe();
      };
    }

    return () => {
      active = false;
    };
  }, [services, useCloudSupabase]);

  const signIn = async (email: string, password: string) => {
    if (useCloudSupabase && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (data.user) {
        const u: AuthUser = {
          id: data.user.id,
          email: data.user.email ?? email,
          fullName: (data.user.user_metadata?.full_name as string) ?? '',
        };
        setUser(u);
        await loadUserProfile(u);
      }
      return;
    }
    await startLocalSession(email, email.split('@')[0] || 'Student');
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    if (useCloudSupabase && supabase) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } },
      });
      if (error) throw error;
      if (data.user && !data.session) {
        throw new Error(
          'Account created! Please confirm your email via the link sent to your inbox, then sign in.',
        );
      }
      if (data.user) {
        const u: AuthUser = {
          id: data.user.id,
          email: data.user.email ?? email,
          fullName,
        };
        setUser(u);
        await loadUserProfile(u);
      }
      return;
    }
    await startLocalSession(email, fullName);
  };

  const startLocalSession = async (email: string, fullName: string) => {
    const existingRaw = window.localStorage.getItem(LOCAL_USER_KEY);
    let id: string;
    if (existingRaw) {
      const parsed = JSON.parse(existingRaw) as AuthUser;
      id = parsed.email === email ? parsed.id : crypto.randomUUID();
    } else {
      id = crypto.randomUUID();
    }
    const u: AuthUser = { id, email, fullName };
    window.localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(u));
    setUser(u);
    const prof = await services.profileService.getOrCreateProfile(id, email, fullName);
    if (!prof.timezone) {
      await services.profileService.updateProfile({ userId: id, timezone: DEFAULT_TIMEZONE });
    }
    setProfile(await services.profileService.getOrCreateProfile(id, email, fullName));
  };

  const signOut = async () => {
    if (useCloudSupabase && supabase) {
      await supabase.auth.signOut();
    }
    window.localStorage.removeItem(LOCAL_USER_KEY);
    setUser(null);
    setProfile(null);
  };

  const refreshProfile = async () => {
    if (!user) return;
    const p = await services.profileService.getOrCreateProfile(user.id, user.email, user.fullName);
    setProfile(p);
  };

  return (
    <AppContext.Provider
      value={{
        services,
        user,
        profile,
        loadingAuth,
        isSupabaseMode: useCloudSupabase,
        signIn,
        signUp,
        signOut,
        startLocalSession,
        refreshProfile,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
