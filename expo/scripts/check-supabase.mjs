// Supabase connection check.
// Run with: npm run test:supabase   (loads variables from .env)
// Prints only status information — never the key or any tokens.
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !key) {
  console.error('FAIL: EXPO_PUBLIC_SUPABASE_URL and/or EXPO_PUBLIC_SUPABASE_ANON_KEY is not set in .env');
  process.exit(1);
}

let failed = false;

// 1. Auth service reachable and key accepted by the API gateway.
try {
  const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
  if (res.ok) {
    console.log(`PASS: Auth service reachable (HTTP ${res.status})`);
  } else {
    failed = true;
    console.error(`FAIL: Auth service returned HTTP ${res.status}${res.status === 401 ? ' (key rejected)' : ''}`);
  }
} catch (e) {
  failed = true;
  console.error(`FAIL: Could not reach Supabase: ${e instanceof Error ? e.message : e}`);
}

// 2. supabase-js client initialises and can query auth state.
try {
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await supabase.auth.getSession();
  if (error) {
    failed = true;
    console.error(`FAIL: supabase-js auth.getSession error: ${error.message}`);
  } else {
    console.log('PASS: supabase-js client initialised');
  }
} catch (e) {
  failed = true;
  console.error(`FAIL: supabase-js client error: ${e instanceof Error ? e.message : e}`);
}

// Use exitCode (not process.exit) — calling process.exit() right after fetch()
// triggers a libuv "UV_HANDLE_CLOSING" assertion crash on Node 24 / Windows.
process.exitCode = failed ? 1 : 0;
