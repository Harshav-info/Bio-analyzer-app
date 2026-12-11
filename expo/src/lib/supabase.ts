import './polyfills'; // resolves to polyfills.native.ts on Android / iOS
import { AppState, Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { authStorage } from './authStorage'; // resolves to authStorage.native.ts on Android / iOS

// EXPO_PUBLIC_* values must be referenced statically so Expo can inline them.
// Only the public publishable/anon key belongs here — never a service-role or secret key.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in .env and restart Expo.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: authStorage,
    persistSession: true,
    autoRefreshToken: true,
    // Only browsers receive OAuth / magic-link redirects in the URL.
    detectSessionInUrl: Platform.OS === 'web',
  },
});

// On native, refresh tokens only while the app is in the foreground
// (recommended by Supabase for React Native). Browsers handle this automatically.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}

/**
 * Lightweight connectivity check against the Supabase Auth service.
 * Returns only a status — never credentials or tokens.
 */
export async function checkSupabaseConnection(): Promise<{ ok: boolean; status: number | null; error?: string }> {
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabaseAnonKey as string },
    });
    return { ok: res.ok, status: res.status };
  } catch (e) {
    return { ok: false, status: null, error: e instanceof Error ? e.message : 'Network error' };
  }
}
