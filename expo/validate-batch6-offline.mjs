/**
 * Phase 7G Batch 6 — Offline-Only Application Service, Auth, Session, Persistence & Regression Suite (25 cases).
 *
 * Covers 25 new unique canonical `OFFLINE_ONLY` (`ci_offline`) IDs:
 * - Authentication (7):      BA-7G-B6-001 through BA-7G-B6-007 (src/auth/authErrors.ts)
 * - Error Handling (4):      BA-7G-B6-008 through BA-7G-B6-011 (src/auth/authErrors.ts, src/services/mutationApi.ts)
 * - Session Management (3):  BA-7G-B6-012 through BA-7G-B6-014 (src/lib/authStorage.ts)
 * - CRUD Operations (5):     BA-7G-B6-015 through BA-7G-B6-019 (src/services/mutationPersistence.ts)
 * - Input Validation (3):    BA-7G-B6-020 through BA-7G-B6-022 (src/services/mutationApi.ts, src/services/dockingApi.ts)
 * - Regression (3):          BA-7G-B6-023 through BA-7G-B6-025 (scripts/postexport-web.mjs, App.tsx)
 *
 * Extracts and executes actual TypeScript functions directly from expo/src and expo/scripts.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';

function loadTsModule(relPath, extraBindings = {}) {
  const fullPath = path.resolve(relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exportsObj = {};
  const moduleObj = { exports: exportsObj };
  const fakeRequire = (spec) => {
    if (extraBindings.__require && Object.prototype.hasOwnProperty.call(extraBindings.__require, spec)) {
      return extraBindings.__require[spec];
    }
    return {};
  };
  const keys = ['exports', 'module', 'require', ...Object.keys(extraBindings).filter(k => k !== '__require')];
  const vals = [exportsObj, moduleObj, fakeRequire, ...keys.slice(3).map(k => extraBindings[k])];
  Function(...keys, `"use strict"; ${transpiled}`)(...vals);
  return moduleObj.exports;
}

const authErrorsMod = loadTsModule('src/auth/authErrors.ts');
const { toFriendlyAuthError } = authErrorsMod;

const authStorageMod = loadTsModule('src/lib/authStorage.ts');
const { authStorage } = authStorageMod;

const mutationApiMod = loadTsModule('src/services/mutationApi.ts');
const {
  MutationApiError,
  getMutationApiBaseUrl,
  validateMutationRequestPayload,
  mapHttpError,
  parseMutationResponse,
} = mutationApiMod;

const persistenceMod = loadTsModule('src/services/mutationPersistence.ts', {
  __require: {
    '../lib/supabase': { supabase: {} },
    './mutationApi': mutationApiMod,
  },
});
const {
  MUTATION_STORAGE_BUCKET,
  DEFAULT_HISTORY_PAGE_SIZE,
  generateUuidV4,
  ensureUuid,
  extractStructureIdentifier,
  buildStoragePath,
} = persistenceMod;

const dockingApiMod = loadTsModule('src/services/dockingApi.ts');
const { SUPPORTED_CURATED_COFACTORS } = dockingApiMod;

const appSrc = fs.readFileSync(path.resolve('App.tsx'), 'utf8');

const results = [];
async function test(caseId, desc, fn) {
  try {
    await fn();
    results.push({ caseId, desc, pass: true });
    console.log(`[PASS] ${caseId}: ${desc}`);
  } catch (err) {
    results.push({ caseId, desc, pass: false, err });
    console.error(`[FAIL] ${caseId}: ${desc} -> ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Authentication (7: BA-7G-B6-001 .. BA-7G-B6-007)
// ---------------------------------------------------------------------------

await test('BA-7G-B6-001', 'toFriendlyAuthError maps invalid_credentials to clean user message', () => {
  const byCode = toFriendlyAuthError({ code: 'invalid_credentials', message: 'internal detail' });
  assert.equal(byCode.message, 'Incorrect email or password.');
  assert.equal(byCode.needsConfirmation, undefined);

  const byRaw = toFriendlyAuthError(new Error('Invalid login credentials'));
  assert.equal(byRaw.message, 'Incorrect email or password.');
});

await test('BA-7G-B6-002', 'toFriendlyAuthError maps email_not_confirmed with needsConfirmation flag', () => {
  const res = toFriendlyAuthError({ code: 'email_not_confirmed' });
  assert.equal(res.needsConfirmation, true);
  assert.ok(res.message.toLowerCase().includes('not been confirmed'));

  const resRaw = toFriendlyAuthError(new Error('Email not confirmed'));
  assert.equal(resRaw.needsConfirmation, true);
});

await test('BA-7G-B6-003', 'toFriendlyAuthError maps user_already_exists & email_exists with suggestLogin', () => {
  for (const err of [
    { code: 'user_already_exists' },
    { code: 'email_exists' },
    new Error('User already registered'),
  ]) {
    const res = toFriendlyAuthError(err);
    assert.equal(res.suggestLogin, true);
    assert.ok(res.message.includes('already exists'));
  }
});

await test('BA-7G-B6-004', 'toFriendlyAuthError formats weak_password reasons (length, characters, pwned)', () => {
  const res = toFriendlyAuthError({
    code: 'weak_password',
    reasons: ['length', 'characters', 'pwned'],
  });
  assert.ok(res.message.includes('make it longer'));
  assert.ok(res.message.includes('mix of letters, numbers and symbols'));
  assert.ok(res.message.includes('data breach'));

  const minimal = toFriendlyAuthError({ name: 'AuthWeakPasswordError', reasons: [] });
  assert.equal(minimal.message, 'Password is too weak.');
});

await test('BA-7G-B6-005', 'toFriendlyAuthError maps email_address_invalid & validation_failed', () => {
  assert.equal(toFriendlyAuthError({ code: 'email_address_invalid' }).message, 'Please enter a valid email address.');
  assert.equal(toFriendlyAuthError({ code: 'validation_failed' }).message, 'Please enter a valid email address.');
});

await test('BA-7G-B6-006', 'toFriendlyAuthError maps signup_disabled to BioAnalyzer notice', () => {
  assert.equal(
    toFriendlyAuthError({ code: 'signup_disabled' }).message,
    'New sign-ups are currently disabled for BioAnalyzer.'
  );
});

await test('BA-7G-B6-007', 'toFriendlyAuthError maps email/request rate limits and HTTP 429', () => {
  const emailLimit = toFriendlyAuthError({ code: 'over_email_send_rate_limit' });
  assert.ok(emailLimit.message.includes('Too many emails sent'));

  const reqLimit = toFriendlyAuthError({ code: 'over_request_rate_limit' });
  assert.ok(reqLimit.message.includes('Too many attempts'));

  const http429 = toFriendlyAuthError({ status: 429 });
  assert.ok(http429.message.includes('Too many attempts'));
});

// ---------------------------------------------------------------------------
// Error Handling (4: BA-7G-B6-008 .. BA-7G-B6-011)
// ---------------------------------------------------------------------------

await test('BA-7G-B6-008', 'toFriendlyAuthError maps retryable/network and null/unknown errors safely', () => {
  assert.ok(toFriendlyAuthError({ name: 'AuthRetryableFetchError' }).message.includes('Network error'));
  assert.ok(toFriendlyAuthError(new Error('Failed to fetch')).message.includes('Network error'));
  assert.equal(toFriendlyAuthError(null).message, 'Something went wrong. Please try again.');
  assert.equal(toFriendlyAuthError(undefined).message, 'Something went wrong. Please try again.');
});

await test('BA-7G-B6-009', 'mapHttpError classifies 401 auth and 400/413/422 validation errors', () => {
  const e401 = mapHttpError(401, 'bad jwt');
  assert.ok(e401 instanceof MutationApiError);
  assert.equal(e401.kind, 'auth');
  assert.equal(e401.status, 401);

  const e400 = mapHttpError(400, 'Residue not found');
  assert.equal(e400.kind, 'validation');
  assert.equal(e400.message, 'Residue not found');

  const e413 = mapHttpError(413);
  assert.equal(e413.kind, 'validation');
  assert.ok(e413.message.includes('maximum allowed upload size'));

  const e422 = mapHttpError(422);
  assert.equal(e422.kind, 'validation');
});

await test('BA-7G-B6-010', 'mapHttpError classifies 429/503 unavailable and 500 server errors', () => {
  assert.equal(mapHttpError(429).kind, 'unavailable');
  assert.equal(mapHttpError(503).kind, 'unavailable');
  const e500 = mapHttpError(500);
  assert.equal(e500.kind, 'server');
  assert.equal(e500.status, 500);
  assert.ok(e500.message.includes('modelling server encountered an error'));
});

await test('BA-7G-B6-011', 'parseMutationResponse rejects null, non-object, and incomplete payloads', () => {
  for (const bad of [null, undefined, 'string', {}, { status: 'failed' }, { status: 'completed' }]) {
    assert.throws(
      () => parseMutationResponse(bad),
      (err) => err instanceof MutationApiError && err.kind === 'server'
    );
  }
});

// ---------------------------------------------------------------------------
// Session Management (3: BA-7G-B6-012 .. BA-7G-B6-014)
// ---------------------------------------------------------------------------

await test('BA-7G-B6-012', 'authStorage returns null and no-ops safely when window is absent (SSR)', async () => {
  const origWindow = globalThis.window;
  try {
    delete globalThis.window;
    assert.equal(await authStorage.getItem('sb-session'), null);
    await authStorage.setItem('sb-session', 'val');
    await authStorage.removeItem('sb-session');
    assert.equal(await authStorage.getItem('sb-session'), null);
  } finally {
    if (origWindow !== undefined) globalThis.window = origWindow;
  }
});

await test('BA-7G-B6-013', 'authStorage round-trips setItem -> getItem -> removeItem via window.localStorage', async () => {
  const store = new Map();
  const origWindow = globalThis.window;
  try {
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: (k) => { store.delete(k); },
      },
    };
    await authStorage.setItem('sb-test-auth', 'session-json');
    assert.equal(await authStorage.getItem('sb-test-auth'), 'session-json');
    await authStorage.removeItem('sb-test-auth');
    assert.equal(await authStorage.getItem('sb-test-auth'), null);
  } finally {
    if (origWindow === undefined) delete globalThis.window;
    else globalThis.window = origWindow;
  }
});

await test('BA-7G-B6-014', 'authStorage isolates independent keys during removeItem', async () => {
  const store = new Map();
  const origWindow = globalThis.window;
  try {
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: (k) => { store.delete(k); },
      },
    };
    await authStorage.setItem('key-a', 'alpha');
    await authStorage.setItem('key-b', 'beta');
    await authStorage.removeItem('key-a');
    assert.equal(await authStorage.getItem('key-a'), null);
    assert.equal(await authStorage.getItem('key-b'), 'beta');
  } finally {
    if (origWindow === undefined) delete globalThis.window;
    else globalThis.window = origWindow;
  }
});

// ---------------------------------------------------------------------------
// CRUD Operations / Persistence (5: BA-7G-B6-015 .. BA-7G-B6-019)
// ---------------------------------------------------------------------------

await test('BA-7G-B6-015', 'generateUuidV4 emits RFC-4122 v4 UUIDs with 100/100 uniqueness', () => {
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const seen = new Set();
  for (let i = 0; i < 100; i++) {
    const id = generateUuidV4();
    assert.match(id, uuidRe);
    seen.add(id);
  }
  assert.equal(seen.size, 100);
});

await test('BA-7G-B6-016', 'ensureUuid preserves valid UUIDs and replaces malformed/empty candidates', () => {
  const valid = '123e4567-e89b-42d3-a456-426614174000';
  assert.equal(ensureUuid(valid), valid);
  const replaced1 = ensureUuid('not-a-uuid');
  const replaced2 = ensureUuid(undefined);
  assert.notEqual(replaced1, 'not-a-uuid');
  assert.match(replaced1, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.match(replaced2, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
});

await test('BA-7G-B6-017', 'extractStructureIdentifier extracts 4-char PDB IDs and returns null for generic names', () => {
  assert.equal(extractStructureIdentifier('1ubq.pdb'), '1UBQ');
  assert.equal(extractStructureIdentifier('3PTB_clean.pdb'), '3PTB');
  assert.equal(extractStructureIdentifier('my_protein.pdb'), null);
  assert.equal(extractStructureIdentifier(''), null);
});

await test('BA-7G-B6-018', 'buildStoragePath enforces exact per-user tenant prefixing', () => {
  const p = buildStoragePath('user-123', 'mut-456', 'mutant.pdb');
  assert.equal(p, 'user-123/mut-456/mutant.pdb');
  assert.ok(p.startsWith('user-123/'));
});

await test('BA-7G-B6-019', 'Persistence constants MUTATION_STORAGE_BUCKET and DEFAULT_HISTORY_PAGE_SIZE match spec', () => {
  assert.equal(MUTATION_STORAGE_BUCKET, 'mutation-structures');
  assert.equal(DEFAULT_HISTORY_PAGE_SIZE, 10);
});

// ---------------------------------------------------------------------------
// Input Validation (3: BA-7G-B6-020 .. BA-7G-B6-022)
// ---------------------------------------------------------------------------

await test('BA-7G-B6-020', 'getMutationApiBaseUrl normalizes trailing slashes and rejects blank/non-HTTP URLs', () => {
  assert.equal(getMutationApiBaseUrl('  https://api.example.com///  '), 'https://api.example.com');
  assert.throws(
    () => getMutationApiBaseUrl('   '),
    (err) => err instanceof MutationApiError && err.kind === 'config'
  );
  assert.throws(
    () => getMutationApiBaseUrl('javascript:alert(1)'),
    (err) => err instanceof MutationApiError && err.kind === 'config'
  );
  assert.throws(
    () => getMutationApiBaseUrl('ftp://invalid.host'),
    (err) => err instanceof MutationApiError && err.kind === 'config'
  );
});

await test('BA-7G-B6-021', 'validateMutationRequestPayload rejects empty PDB, bad residue, invalid AA, and WT===target', () => {
  const valid = {
    pdb_text: 'ATOM      1  CA  ALA A  46       1.000   2.000   3.000  1.00 20.00           C',
    chain_id: 'A',
    residue_number: 46,
    expected_wild_type: 'ALA',
    target_amino_acid: 'TRP',
  };
  assert.doesNotThrow(() => validateMutationRequestPayload(valid));

  for (const mutated of [
    { ...valid, pdb_text: '   ' },
    { ...valid, chain_id: '' },
    { ...valid, residue_number: 46.5 },
    { ...valid, expected_wild_type: 'AL' },
    { ...valid, target_amino_acid: 'ALA' },
  ]) {
    assert.throws(
      () => validateMutationRequestPayload(mutated),
      (err) => err instanceof MutationApiError && err.kind === 'validation'
    );
  }
});

await test('BA-7G-B6-022', 'SUPPORTED_CURATED_COFACTORS contains exact {NAD, NAP, NDP, FAD} and excludes uncurated', () => {
  assert.deepEqual([...SUPPORTED_CURATED_COFACTORS].sort(), ['FAD', 'NAD', 'NAP', 'NDP']);
  for (const unsupported of ['HEM', 'ATP', 'GTP', 'ZN']) {
    assert.equal(SUPPORTED_CURATED_COFACTORS.has(unsupported), false);
  }
});

// ---------------------------------------------------------------------------
// Regression (3: BA-7G-B6-023 .. BA-7G-B6-025)
// ---------------------------------------------------------------------------

await test('BA-7G-B6-023', 'postexport-web.mjs is idempotent and writes matching 404.html with 1 favicon.svg link', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ba-postexport-'));
  try {
    const tmpDist = path.join(tmpDir, 'dist');
    fs.mkdirSync(tmpDist, { recursive: true });
    fs.writeFileSync(
      path.join(tmpDist, 'index.html'),
      '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><link rel="icon" href="/favicon.ico"/><title>BioAnalyzer</title></head><body><div id="root"></div><script src="/Bio-analyzer-app/_expo/static/js/web/entry.js" defer></script></body></html>',
      'utf8'
    );
    const scriptPath = path.resolve('scripts/postexport-web.mjs');
    const env = { ...process.env, EXPO_BASE_URL: '/Bio-analyzer-app' };
    // Run twice to prove idempotency
    for (let run = 0; run < 2; run++) {
      const r = spawnSync(process.execPath, [scriptPath], { cwd: tmpDir, env, encoding: 'utf8' });
      // Copy asset into tmpDir/assets so script finds favicon.svg relative to cwd if needed
      if (r.status !== 0 && run === 0) {
        fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true });
        fs.copyFileSync(path.resolve('assets/favicon.svg'), path.join(tmpDir, 'assets/favicon.svg'));
        const retry = spawnSync(process.execPath, [scriptPath], { cwd: tmpDir, env, encoding: 'utf8' });
        assert.equal(retry.status, 0, `postexport-web.mjs failed: ${retry.stderr}`);
      } else {
        assert.equal(r.status, 0, `postexport-web.mjs run ${run + 1} failed: ${r.stderr}`);
      }
    }
    const idxHtml = fs.readFileSync(path.join(tmpDist, 'index.html'), 'utf8');
    const notFoundHtml = fs.readFileSync(path.join(tmpDist, '404.html'), 'utf8');
    assert.equal(idxHtml, notFoundHtml);
    assert.equal((idxHtml.match(/rel="icon"/g) || []).length, 1);
    assert.ok(idxHtml.includes('/Bio-analyzer-app/favicon.svg'));
    assert.ok(fs.existsSync(path.join(tmpDist, 'favicon.svg')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

await test('BA-7G-B6-024', 'App.tsx chatClose preserves >=24x24px WCAG 2.2 AA target-size regression guard', () => {
  const m = appSrc.match(/chatClose:\s*\{([^}]+)\}/);
  assert.ok(m, 'chatClose style missing in App.tsx');
  const minW = Number((m[1].match(/minWidth:\s*(\d+)/) || [])[1] || 0);
  const minH = Number((m[1].match(/minHeight:\s*(\d+)/) || [])[1] || 0);
  assert.ok(minW >= 24 && minH >= 24, `chatClose must be >=24x24, got ${minW}x${minH}`);
});

await test('BA-7G-B6-025', 'App.tsx Advanced Tools dropdown preserves maxHeight bound and ScrollView for mobile landscape', () => {
  assert.ok(appSrc.includes("maxHeight: '72%'"), 'dropdown maxHeight bound missing in App.tsx');
  assert.ok(
    /testID="nav-advanced-menu"[\s\S]{0,160}<ScrollView/.test(appSrc),
    'nav-advanced-menu must wrap items in ScrollView for short landscape viewports'
  );
});

// Summary
const failed = results.filter(r => !r.pass);
console.log(`\nPhase 7G Batch 6 Offline Validation Summary: ${results.length - failed.length}/${results.length} PASSED`);
if (failed.length > 0) {
  process.exit(1);
}
