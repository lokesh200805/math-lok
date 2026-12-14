import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { FontSizeOption, Profile, ThemeMode } from '../types/database';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  recoveryMode: boolean;
  clearRecoveryMode: () => void;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, displayName: string) => Promise<{
    error: string | null;
    needsEmailVerification: boolean;
  }>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>;
  resendVerification: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string, currentPassword?: string) => Promise<{ error: string | null }>;
  updateProfile: (updates: Partial<Pick<Profile, 'display_name' | 'bio' | 'theme' | 'accent_color' | 'font_size' | 'avatar_path'>>) => Promise<{ error: string | null }>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function applyThemeToDocument(theme: ThemeMode, accentColor: string, fontSize: FontSizeOption) {
  const root = document.documentElement;
  if (theme === 'light') {
    root.classList.remove('dark');
    root.classList.add('light');
  } else {
    root.classList.remove('light');
    root.classList.add('dark');
  }
  root.style.setProperty('--accent-primary', accentColor || '#2979FF');
  const pxMap: Record<FontSizeOption, string> = {
    small: '14.5px',
    medium: '16px',
    large: '17.5px',
  };
  root.style.setProperty('--base-font-size', pxMap[fontSize] ?? '16px');
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'light' ? '#F3F6FB' : '#071426');
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [recoveryMode, setRecoveryMode] = useState(false);

  const loadProfile = useCallback(async (uid: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', uid)
      .maybeSingle();

    if (!error && data) {
      const prof = data as Profile;
      setProfile(prof);
      applyThemeToDocument(prof.theme, prof.accent_color, prof.font_size);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) {
      await loadProfile(user.id);
    }
  }, [user, loadProfile]);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        loadProfile(data.session.user.id).finally(() => {
          if (active) setLoading(false);
        });
      } else {
        applyThemeToDocument('dark', '#2979FF', 'medium');
        setLoading(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
      }
      if (nextSession?.user) {
        loadProfile(nextSession.user.id);
      } else {
        setProfile(null);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return { error: error ? error.message : null };
  };

  const signUp = async (email: string, password: string, displayName: string) => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth`,
        data: { display_name: displayName.trim() || 'Mathematician' },
      },
    });
    if (error) {
      return { error: error.message, needsEmailVerification: false };
    }
    const needsEmailVerification = Boolean(data.user && !data.session);
    return { error: null, needsEmailVerification };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setRecoveryMode(false);
  };

  const requestPasswordReset = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth?mode=recovery`,
    });
    return { error: error ? error.message : null };
  };

  const resendVerification = async (email: string) => {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth` },
    });
    return { error: error ? error.message : null };
  };

  const updatePassword = async (newPassword: string, currentPassword?: string) => {
    if (currentPassword && user?.email) {
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });
      if (verifyError) {
        return { error: 'Current password is incorrect.' };
      }
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (!error) {
      setRecoveryMode(false);
    }
    return { error: error ? error.message : null };
  };

  const updateProfile = async (
    updates: Partial<Pick<Profile, 'display_name' | 'bio' | 'theme' | 'accent_color' | 'font_size' | 'avatar_path'>>
  ) => {
    if (!user) return { error: 'Not authenticated.' };
    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', user.id)
      .select()
      .single();

    if (error || !data) {
      return { error: error?.message ?? 'Failed to update profile.' };
    }
    const nextProf = data as Profile;
    setProfile(nextProf);
    applyThemeToDocument(nextProf.theme, nextProf.accent_color, nextProf.font_size);
    return { error: null };
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        recoveryMode,
        clearRecoveryMode: () => setRecoveryMode(false),
        signIn,
        signUp,
        signOut,
        requestPasswordReset,
        resendVerification,
        updatePassword,
        updateProfile,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
