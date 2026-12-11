import fs from 'node:fs';
import path from 'node:path';

/**
 * Validates BioAnalyzer deployment and runtime configuration without ever printing secret values.
 * Usage:
 *   node scripts/validate-config.mjs [--production] [--require-live-url]
 */

const args = new Set(process.argv.slice(2));
const isProd = args.has('--production');
const requireLiveUrl = args.has('--require-live-url');

// Optionally load local .env when running locally (CI sets real env vars directly)
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

const errors = [];
const warnings = [];

function isLocalHost(hostname) {
  const h = hostname.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1' || h.endsWith('.local');
}

// 1. Supabase URL
const supabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').trim();
if (!supabaseUrl || supabaseUrl.includes('your-project-id')) {
  errors.push('EXPO_PUBLIC_SUPABASE_URL is missing or still a placeholder.');
} else {
  try {
    const u = new URL(supabaseUrl);
    if (u.protocol !== 'https:') errors.push('EXPO_PUBLIC_SUPABASE_URL must use https://.');
  } catch {
    errors.push('EXPO_PUBLIC_SUPABASE_URL is not a valid URL.');
  }
}

// 2. Supabase publishable/anon key (never print value)
const supabaseKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '').trim();
if (!supabaseKey || supabaseKey.includes('replace-with')) {
  errors.push('EXPO_PUBLIC_SUPABASE_ANON_KEY is missing or still a placeholder.');
} else if (supabaseKey.toLowerCase().includes('service_role')) {
  errors.push('EXPO_PUBLIC_SUPABASE_ANON_KEY appears to reference a service_role key (FORBIDDEN in frontend).');
}

// 3. Forbidden frontend secret env vars
for (const forbidden of ['EXPO_PUBLIC_GROQ_API_KEY', 'EXPO_PUBLIC_GOOGLE_API_KEY', 'EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY']) {
  if (process.env[forbidden] && process.env[forbidden].trim()) {
    errors.push(`Forbidden frontend env var ${forbidden} is set.`);
  }
}

// 4. Backend API URL
const apiUrl = (process.env.EXPO_PUBLIC_API_URL || '').trim();
if (!apiUrl) {
  warnings.push('EXPO_PUBLIC_API_URL is unset (Mutant Viewer & Ligand Docking backend calls will be unavailable).');
} else {
  try {
    const u = new URL(apiUrl);
    if (!['http:', 'https:'].includes(u.protocol)) {
      errors.push('EXPO_PUBLIC_API_URL must start with http:// or https://.');
    }
    if (isProd && (u.protocol !== 'https:' || isLocalHost(u.hostname))) {
      errors.push('EXPO_PUBLIC_API_URL must be a publicly accessible https:// host in --production mode.');
    }
  } catch {
    errors.push('EXPO_PUBLIC_API_URL is not a valid URL.');
  }
}

// 5. EXPO_BASE_URL
const expoBaseUrl = (process.env.EXPO_BASE_URL || '').trim();
if (expoBaseUrl) {
  if (!expoBaseUrl.startsWith('/')) {
    errors.push('EXPO_BASE_URL must start with "/".');
  }
  if (expoBaseUrl.length > 1 && expoBaseUrl.endsWith('/')) {
    errors.push('EXPO_BASE_URL must not have a trailing slash.');
  }
}

// 6. BASE_URL (live E2E target)
const baseUrl = (process.env.BASE_URL || '').trim();
if (requireLiveUrl && !baseUrl) {
  errors.push('BASE_URL is required when --require-live-url is enabled.');
} else if (baseUrl) {
  try {
    const u = new URL(baseUrl);
    if (u.protocol !== 'https:' || isLocalHost(u.hostname)) {
      errors.push('BASE_URL must be a live https:// deployment URL (localhost/127.0.0.1 is forbidden for Selenium E2E).');
    }
  } catch {
    errors.push('BASE_URL is not a valid URL.');
  }
}

for (const w of warnings) console.warn(`[WARN] ${w}`);
if (errors.length > 0) {
  for (const e of errors) console.error(`[FAIL] ${e}`);
  process.exit(1);
}

console.log(
  `[PASS] Configuration valid (mode=${isProd ? 'production' : 'standard'}, requireLiveUrl=${requireLiveUrl}, expoBaseUrl=${expoBaseUrl || '/'})`
);
