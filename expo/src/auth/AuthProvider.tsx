import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { toFriendlyAuthError, type FriendlyAuthError } from './authErrors';

export type SignUpResult =
  | { status: 'signed_in' }
  | { status: 'confirmation_required'; email: string }
  | { status: 'error'; error: FriendlyAuthError };

export type SignInResult = { status: 'signed_in' } | { status: 'error'; error: FriendlyAuthError };

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  /** True while the stored session is being restored on app start. */
  initializing: boolean;
  signUp: (email: string, password: string) => Promise<SignUpResult>;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signOut: () => Promise<{ error?: FriendlyAuthError }>;
  resendConfirmation: (email: string) => Promise<{ error?: FriendlyAuthError }>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** Where Supabase confirmation links should return to (web only; native uses the project Site URL). */
const emailRedirectTo = (): string | undefined =>
  Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : undefined;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let mounted = true;

    // Restore any persisted session (SQLite on Android/iOS, localStorage on web).
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        setInitializing(false);
      })
      .catch(() => {
        if (mounted) setInitializing(false);
      });

    // Keep state in sync with sign-in, sign-out, token refresh and other tabs.
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!mounted) return;
      setSession(newSession);
      setInitializing(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      initializing,

      async signUp(email, password) {
        try {
          const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: emailRedirectTo() },
          });
          if (error) return { status: 'error', error: toFriendlyAuthError(error) };

          // With email confirmation enabled, Supabase hides duplicate emails by returning
          // a user with no identities instead of an error.
          if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
            return {
              status: 'error',
              error: { message: 'An account with this email already exists. Please log in instead.', suggestLogin: true },
            };
          }
          if (data.session) return { status: 'signed_in' };
          return { status: 'confirmation_required', email };
        } catch (e) {
          return { status: 'error', error: toFriendlyAuthError(e) };
        }
      },

      async signIn(email, password) {
        try {
          const { error } = await supabase.auth.signInWithPassword({ email, password });
          if (error) return { status: 'error', error: toFriendlyAuthError(error) };
          return { status: 'signed_in' };
        } catch (e) {
          return { status: 'error', error: toFriendlyAuthError(e) };
        }
      },

      async signOut() {
        try {
          // 'local' signs out this device/browser only; other devices stay signed in.
          const { error } = await supabase.auth.signOut({ scope: 'local' });
          return error ? { error: toFriendlyAuthError(error) } : {};
        } catch (e) {
          return { error: toFriendlyAuthError(e) };
        }
      },

      async resendConfirmation(email) {
        try {
          const { error } = await supabase.auth.resend({
            type: 'signup',
            email,
            options: { emailRedirectTo: emailRedirectTo() },
          });
          return error ? { error: toFriendlyAuthError(error) } : {};
        } catch (e) {
          return { error: toFriendlyAuthError(e) };
        }
      },
    }),
    [session, initializing]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}
