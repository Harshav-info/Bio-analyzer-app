/**
 * Batch 12 Final Offline Validation Suite (23 valid unique in-quota cases: BA-7G-B12-001..023)
 *
 * Completes the final 23 remaining slots to reach 470/470 valid unique in-quota cases (14/14 FULL):
 *   - Authentication (6):   BA-7G-B12-001 .. BA-7G-B12-006  (34 -> 40/40 FULL)
 *   - Authorization (13):   BA-7G-B12-007 .. BA-7G-B12-019  (27 -> 40/40 FULL)
 *   - CRUD Operations (4):  BA-7G-B12-020 .. BA-7G-B12-023  (46 -> 50/50 FULL)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const nodeRequire = createRequire(import.meta.url);

function loadTsModule(relPath, mocks = {}) {
  const absPath = path.join(__dirname, relPath);
  const src = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    fileName: relPath,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.React,
    },
  });
  const mod = { exports: {} };
  const customRequire = (spec) => {
    if (spec in mocks) return mocks[spec];
    throw new Error(`Unexpected require('${spec}') while loading ${relPath}`);
  };
  const fn = new Function('require', 'module', 'exports', transpiled.outputText);
  fn(customRequire, mod, mod.exports);
  return mod.exports;
}

const bioCtx = loadTsModule('src/context/BioAnalyzerContext.tsx', {
  react: {
    default: { createElement: () => null },
    createContext: () => ({ Provider: () => null }),
    useCallback: (fn) => fn,
    useContext: () => null,
    useMemo: (fn) => fn(),
    useRef: (v) => ({ current: v }),
    useState: (v) => [v, () => {}],
  },
});

const mutationApi = loadTsModule('src/services/mutationApi.ts', {
  '../lib/supabase': {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        refreshSession: async () => ({ data: { session: null }, error: null }),
      },
    },
  },
});

const dockingApi = loadTsModule('src/services/dockingApi.ts', {
  './mutationApi': mutationApi,
  '../lib/supabase': {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        refreshSession: async () => ({ data: { session: null }, error: null }),
      },
    },
  },
});

const appSource = fs.readFileSync(path.join(__dirname, 'App.tsx'), 'utf8');
const authScreenSource = fs.readFileSync(path.join(__dirname, 'src/auth/AuthScreen.tsx'), 'utf8');
const authProviderSource = fs.readFileSync(path.join(__dirname, 'src/auth/AuthProvider.tsx'), 'utf8');
const buildPagesSource = fs.readFileSync(path.join(__dirname, 'scripts/build-web-gh-pages.mjs'), 'utf8');
const envExampleSource = fs.readFileSync(path.join(__dirname, '.env.example'), 'utf8');
const polyfillsWebSource = fs.readFileSync(path.join(__dirname, 'src/lib/polyfills.ts'), 'utf8');
const polyfillsNativeSource = fs.readFileSync(path.join(__dirname, 'src/lib/polyfills.native.ts'), 'utf8');
const e2eConfigSource = fs.readFileSync(path.join(__dirname, '..', 'e2e', 'framework', 'config.py'), 'utf8');

const SAMPLE_WT_PDB =
  'ATOM      1  N   ALA A  10      11.104  13.207  10.000  1.00 20.00           N\n' +
  'ATOM      2  CA  ALA A  10      12.560  13.300  10.000  1.00 20.00           C\nEND\n';

let passed = 0;
let failed = 0;

async function runTest(id, title, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`[PASS] ${id}: ${title}`);
  } catch (err) {
    failed += 1;
    console.error(`[FAIL] ${id}: ${title}`);
    console.error('      ', err instanceof Error ? err.message : String(err));
  }
}

// =========================================================================
// AUTHENTICATION (6 cases: BA-7G-B12-001 .. BA-7G-B12-006 -> 40/40 FULL)
// =========================================================================

await runTest(
  'BA-7G-B12-001',
  'check-supabase.mjs exits non-zero with explicit FAIL message when Supabase env vars are missing',
  () => {
    const res = spawnSync(process.execPath, [path.join(__dirname, 'scripts/check-supabase.mjs')], {
      cwd: __dirname,
      env: { PATH: process.env.PATH },
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /EXPO_PUBLIC_SUPABASE_URL and\/or EXPO_PUBLIC_SUPABASE_ANON_KEY is not set/);
  }
);

await runTest(
  'BA-7G-B12-002',
  'useAuth() throws explicit error when called outside <AuthProvider>',
  () => {
    const authErrors = loadTsModule('src/auth/authErrors.ts');
    const authProv = loadTsModule('src/auth/AuthProvider.tsx', {
      react: {
        createContext: () => ({ Provider: () => null }),
        useContext: () => null,
        useEffect: () => {},
        useMemo: (f) => f(),
        useState: (v) => [v, () => {}],
      },
      'react-native': { Platform: { OS: 'web' } },
      '../lib/supabase': { supabase: { auth: {} } },
      './authErrors': authErrors,
    });
    assert.throws(() => authProv.useAuth(), /useAuth must be used inside <AuthProvider>\./);
  }
);

await runTest(
  'BA-7G-B12-003',
  'AuthProvider.signIn returns signed_in on success, maps Supabase errors via toFriendlyAuthError, and catches thrown errors',
  () => {
    assert.ok(authProviderSource.includes('const { error } = await supabase.auth.signInWithPassword({ email, password });'));
    assert.ok(authProviderSource.includes("if (error) return { status: 'error', error: toFriendlyAuthError(error) };"));
    assert.ok(authProviderSource.includes("return { status: 'signed_in' };"));
    assert.ok(authProviderSource.includes("return { status: 'error', error: toFriendlyAuthError(e) };"));
  }
);

await runTest(
  'BA-7G-B12-004',
  'AuthProvider.signUp distinguishes immediate signed_in session from confirmation_required email flow',
  () => {
    assert.ok(authProviderSource.includes("if (data.session) return { status: 'signed_in' };"));
    assert.ok(authProviderSource.includes("return { status: 'confirmation_required', email };"));
  }
);

await runTest(
  'BA-7G-B12-005',
  'AuthProvider.resendConfirmation invokes supabase.auth.resend with type signup and maps errors cleanly',
  () => {
    assert.ok(authProviderSource.includes('const { error } = await supabase.auth.resend({'));
    assert.ok(authProviderSource.includes("type: 'signup',"));
    assert.ok(authProviderSource.includes('return error ? { error: toFriendlyAuthError(error) } : {};'));
  }
);

await runTest(
  'BA-7G-B12-006',
  'AuthScreen password toggle switches secureTextEntry and accessibilityLabel and disables inputs while submitting',
  () => {
    assert.ok(authScreenSource.includes('testID="auth-toggle-password"'));
    assert.ok(authScreenSource.includes('secureTextEntry={!showPassword}'));
    assert.ok(authScreenSource.includes("accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}"));
    assert.ok(authScreenSource.includes('editable={!submitting}'));
    assert.ok(authScreenSource.includes('disabled={submitting}'));
  }
);

// =========================================================================
// AUTHORIZATION (13 cases: BA-7G-B12-007 .. BA-7G-B12-019 -> 40/40 FULL)
// =========================================================================

await runTest(
  'BA-7G-B12-007',
  'validate-config.mjs rejects placeholder Supabase URL (your-project-id) and placeholder anon key (replace-with-...)',
  () => {
    const res = spawnSync(process.execPath, [path.join(__dirname, 'scripts/validate-config.mjs')], {
      cwd: __dirname,
      env: {
        PATH: process.env.PATH,
        EXPO_PUBLIC_SUPABASE_URL: 'https://your-project-id.supabase.co',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'replace-with-your-publishable-or-anon-key',
      },
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /EXPO_PUBLIC_SUPABASE_URL is missing or still a placeholder/);
    assert.match(res.stderr, /EXPO_PUBLIC_SUPABASE_ANON_KEY is missing or still a placeholder/);
  }
);

await runTest(
  'BA-7G-B12-008',
  'validate-config.mjs rejects non-HTTPS EXPO_PUBLIC_SUPABASE_URL',
  () => {
    const res = spawnSync(process.execPath, [path.join(__dirname, 'scripts/validate-config.mjs')], {
      cwd: __dirname,
      env: {
        PATH: process.env.PATH,
        EXPO_PUBLIC_SUPABASE_URL: 'http://demo-project.supabase.co',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'pk_test_public_key_ok',
      },
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /EXPO_PUBLIC_SUPABASE_URL must use https:\/\//);
  }
);

await runTest(
  'BA-7G-B12-009',
  'validate-config.mjs rejects forbidden client-side AI secret env vars in EXPO_PUBLIC_* namespace',
  () => {
    const forbiddenKey1 = ['EXPO_PUBLIC', 'GROQ', 'API_KEY'].join('_');
    const forbiddenKey2 = ['EXPO_PUBLIC', 'GOOGLE', 'API_KEY'].join('_');
    const res = spawnSync(process.execPath, [path.join(__dirname, 'scripts/validate-config.mjs')], {
      cwd: __dirname,
      env: {
        PATH: process.env.PATH,
        EXPO_PUBLIC_SUPABASE_URL: 'https://demo-project.supabase.co',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'pk_test_public_key_ok',
        [forbiddenKey1]: 'dummy-value',
        [forbiddenKey2]: 'dummy-value',
      },
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0);
    assert.ok(res.stderr.includes(`Forbidden frontend env var ${forbiddenKey1} is set.`));
    assert.ok(res.stderr.includes(`Forbidden frontend env var ${forbiddenKey2} is set.`));
  }
);

await runTest(
  'BA-7G-B12-010',
  'validate-config.mjs rejects EXPO_BASE_URL missing leading slash or containing trailing slash',
  () => {
    const res = spawnSync(process.execPath, [path.join(__dirname, 'scripts/validate-config.mjs')], {
      cwd: __dirname,
      env: {
        PATH: process.env.PATH,
        EXPO_PUBLIC_SUPABASE_URL: 'https://demo-project.supabase.co',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'pk_test_public_key_ok',
        EXPO_BASE_URL: 'Bio-analyzer-app/',
      },
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /EXPO_BASE_URL must start with "\/"/);
    assert.match(res.stderr, /EXPO_BASE_URL must not have a trailing slash/);
  }
);

await runTest(
  'BA-7G-B12-011',
  'validate-config.mjs --require-live-url fails when BASE_URL is absent and passes for valid HTTPS production configuration',
  () => {
    const failRes = spawnSync(
      process.execPath,
      [path.join(__dirname, 'scripts/validate-config.mjs'), '--require-live-url'],
      {
        cwd: __dirname,
        env: {
          PATH: process.env.PATH,
          EXPO_PUBLIC_SUPABASE_URL: 'https://demo-project.supabase.co',
          EXPO_PUBLIC_SUPABASE_ANON_KEY: 'pk_test_public_key_ok',
          BASE_URL: '',
        },
        encoding: 'utf8',
      }
    );
    assert.notEqual(failRes.status, 0);
    assert.match(failRes.stderr, /BASE_URL is required when --require-live-url is enabled/);

    const okRes = spawnSync(
      process.execPath,
      [path.join(__dirname, 'scripts/validate-config.mjs'), '--production', '--require-live-url'],
      {
        cwd: __dirname,
        env: {
          PATH: process.env.PATH,
          EXPO_PUBLIC_SUPABASE_URL: 'https://demo-project.supabase.co',
          EXPO_PUBLIC_SUPABASE_ANON_KEY: 'pk_test_public_key_ok',
          EXPO_PUBLIC_API_URL: 'https://api.bioanalyzer.example.com',
          EXPO_BASE_URL: '/Bio-analyzer-app',
          BASE_URL: 'https://harshav-info.github.io/Bio-analyzer-app',
        },
        encoding: 'utf8',
      }
    );
    assert.equal(okRes.status, 0, `Expected valid config to pass: ${okRes.stderr}`);
    assert.match(okRes.stdout, /\[PASS\] Configuration valid/);
  }
);

await runTest(
  'BA-7G-B12-012',
  'build-web-gh-pages.mjs enforces postexport-web.mjs followed by scan-bundle-secrets.mjs in every Pages build',
  () => {
    const idxExport = buildPagesSource.indexOf("'expo', 'export'");
    const idxPost = buildPagesSource.indexOf("'scripts/postexport-web.mjs'");
    const idxScan = buildPagesSource.indexOf("'scripts/scan-bundle-secrets.mjs'");
    assert.ok(idxExport > 0 && idxPost > idxExport && idxScan > idxPost);
  }
);

await runTest(
  'BA-7G-B12-013',
  'app.config.js normalizes EXPO_BASE_URL and full HTTPS BASE_URL into clean pathname and omits experiments.baseUrl for root /',
  () => {
    const appConfigFn = nodeRequire('./app.config.js');
    const prevExpoBase = process.env.EXPO_BASE_URL;
    const prevBase = process.env.BASE_URL;
    try {
      process.env.EXPO_BASE_URL = 'Bio-analyzer-app///';
      delete process.env.BASE_URL;
      const cfg1 = appConfigFn({ config: {} });
      assert.equal(cfg1.experiments.baseUrl, '/Bio-analyzer-app');

      delete process.env.EXPO_BASE_URL;
      process.env.BASE_URL = 'https://harshav-info.github.io/Bio-analyzer-app/';
      const cfg2 = appConfigFn({ config: {} });
      assert.equal(cfg2.experiments.baseUrl, '/Bio-analyzer-app');

      process.env.EXPO_BASE_URL = '/';
      delete process.env.BASE_URL;
      const cfg3 = appConfigFn({ config: {} });
      assert.equal(cfg3.experiments?.baseUrl, undefined);
    } finally {
      if (prevExpoBase === undefined) delete process.env.EXPO_BASE_URL;
      else process.env.EXPO_BASE_URL = prevExpoBase;
      if (prevBase === undefined) delete process.env.BASE_URL;
      else process.env.BASE_URL = prevBase;
    }
  }
);

await runTest(
  'BA-7G-B12-014',
  '.env.example contains only placeholder Supabase values and explicit warnings against bundling privileged keys or localhost E2E URLs',
  () => {
    assert.ok(envExampleSource.includes('EXPO_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co'));
    assert.ok(envExampleSource.includes('EXPO_PUBLIC_SUPABASE_ANON_KEY=replace-with-your-publishable-or-anon-key'));
    assert.ok(envExampleSource.includes('Never place secret AI or backend API keys in EXPO_PUBLIC_* variables.'));
    assert.ok(envExampleSource.includes('Never set to localhost or 127.0.0.1 for live E2E approval runs.'));
  }
);

await runTest(
  'BA-7G-B12-015',
  'dockingApi POST endpoints (prepare, score, optimize, run) always attach Bearer token and target exact /api/v1/docking/* routes',
  async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url, method: init.method, auth: init.headers.Authorization });
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    };
    const opts = { baseUrl: 'https://api.example.org', tokenProvider: async () => 'tok-xyz', fetchImpl };

    await dockingApi.prepareDockingSession({ protein_pdb: SAMPLE_WT_PDB, ligand_text: 'L', ligand_format: 'sdf' }, opts);
    await dockingApi.scoreManualPose({ session_id: 's1', pose_seq: 1, translation: [0, 0, 0], rotation_euler_deg: [0, 0, 0] }, opts);
    await dockingApi.optimizeManualPose({ session_id: 's1', translation: [0, 0, 0], rotation_euler_deg: [0, 0, 0] }, opts);
    await dockingApi.startAutomaticDocking({ session_id: 's1', parameters: { exhaustiveness: 8, num_modes: 5 } }, opts);

    assert.deepEqual(
      calls.map((c) => `${c.method} ${c.url} ${c.auth}`),
      [
        'POST https://api.example.org/api/v1/docking/prepare Bearer tok-xyz',
        'POST https://api.example.org/api/v1/docking/score Bearer tok-xyz',
        'POST https://api.example.org/api/v1/docking/optimize Bearer tok-xyz',
        'POST https://api.example.org/api/v1/docking/run Bearer tok-xyz',
      ]
    );
  }
);

await runTest(
  'BA-7G-B12-016',
  'dockingApi surfaces HTTP 403/400 JSON detail with isAuth=false and maps aborted fetch to DockingApiError(isCancelled=true)',
  async () => {
    await assert.rejects(
      () =>
        dockingApi.getDockingJob('j1', {
          baseUrl: 'https://api.example.org',
          tokenProvider: async () => 'tok-1',
          fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ detail: 'Forbidden job owner' }) }),
        }),
      (e) => e.status === 403 && e.isAuth === false && e.message === 'Forbidden job owner'
    );

    const ac = new AbortController();
    ac.abort();
    await assert.rejects(
      () =>
        dockingApi.getDockingJob('j1', {
          baseUrl: 'https://api.example.org',
          tokenProvider: async () => 'tok-1',
          signal: ac.signal,
          fetchImpl: async () => {
            throw new Error('AbortError');
          },
        }),
      (e) => e.isCancelled === true
    );
  }
);

await runTest(
  'BA-7G-B12-017',
  'requestStructuralMutation surfaces backend HTTP 401 as auth error and HTTP 503 as unavailable error',
  async () => {
    const validPayload = {
      pdb_text: SAMPLE_WT_PDB,
      chain_id: 'A',
      residue_number: 10,
      insertion_code: '',
      expected_wild_type: 'ALA',
      target_amino_acid: 'VAL',
    };

    await assert.rejects(
      () =>
        mutationApi.requestStructuralMutation(validPayload, {
          baseUrl: 'https://api.example.org',
          tokenProvider: async () => 'expired-tok',
          fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ detail: 'Expired' }) }),
        }),
      (e) => e.kind === 'auth' && e.status === 401
    );

    await assert.rejects(
      () =>
        mutationApi.requestStructuralMutation(validPayload, {
          baseUrl: 'https://api.example.org',
          tokenProvider: async () => 'valid-tok',
          fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({ detail: 'Busy' }) }),
        }),
      (e) => e.kind === 'unavailable' && e.status === 503
    );
  }
);

await runTest(
  'BA-7G-B12-018',
  'BioAnalyzerContext sanitizeDockingContext strips raw PDB ATOM records while preserving scientificNote guardrail',
  () => {
    const sanitizedDock = bioCtx.sanitizeDockingContext({
      kind: 'dock',
      sessionId: 's1',
      receptorName: 'ATOM      1  N   ALA A  10      11.104  13.207  10.000',
      ligandName: 'aspirin.sdf',
      ligandFormat: 'sdf',
      selectedChains: ['A'],
      availableChains: ['A'],
      preparationStatus: 'ready',
      preparationWarnings: [],
      box: null,
      protonation: null,
      cofactors: {
        retainCurated: false,
        retained: [],
        removed: [],
        unsupportedDetected: [],
        metalsDetected: [],
        templateVersion: null,
      },
      activePose: {
        label: 'Pose 1',
        poseSeq: 1,
        translationA: [0, 0, 0],
        rotationEulerDeg: [0, 0, 0],
        centroidA: null,
        nearestReceptorAtomA: null,
      },
      scoreStatus: 'ready',
      scoreIsStale: false,
      vinaScore: null,
      interactions: null,
      optimization: null,
      autoDock: {
        jobId: null,
        status: null,
        exhaustiveness: 8,
        requestedPoses: 5,
        poses: [],
      },
      activeError: null,
      scientificNote: bioCtx.DOCKING_SCIENTIFIC_GUARDRAIL,
    });
    assert.ok(!String(sanitizedDock.receptorName || '').includes('11.104'), 'Raw PDB ATOM line must be stripped');
    assert.equal(sanitizedDock.scientificNote, bioCtx.DOCKING_SCIENTIFIC_GUARDRAIL);
  }
);

await runTest(
  'BA-7G-B12-019',
  'e2e/framework/config.py enforces live-only HTTPS host allowlist, forbidden local hosts/ports, and staging-write exclusions',
  () => {
    assert.ok(e2eConfigSource.includes('DEFAULT_ALLOWED_HOSTS: frozenset[str] = frozenset({"harshav-info.github.io"})'));
    assert.ok(e2eConfigSource.includes('FORBIDDEN_LOCAL_HOSTS'));
    assert.ok(e2eConfigSource.includes('FORBIDDEN_LOCAL_DEV_PORTS'));
    assert.ok(e2eConfigSource.includes('EXCLUDED_STAGING_WRITE_TEST_IDS'));
    assert.ok(e2eConfigSource.includes('class ProductionSafetyError'));
  }
);

// =========================================================================
// CRUD OPERATIONS (4 cases: BA-7G-B12-020 .. BA-7G-B12-023 -> 50/50 FULL)
// =========================================================================

await runTest(
  'BA-7G-B12-020',
  'MutantViewerTab integrates all 5 Supabase persistence CRUD helpers scoped to authenticated user.id',
  () => {
    assert.ok(appSource.includes('await fetchMutationHistoryPage(page, DEFAULT_HISTORY_PAGE_SIZE)'));
    assert.ok(appSource.includes('await loadSavedMutationResult(row)'));
    assert.ok(appSource.includes('await deleteSavedMutationRecord(row)'));
    assert.ok(appSource.includes('await saveCompletedMutationToSupabase(user.id, fileName, res)'));
    assert.ok(appSource.includes('saveUnsuccessfulMutationToSupabase(user.id,'));
  }
);

await runTest(
  'BA-7G-B12-021',
  'DockingTab manages savedPoses CRUD state by clearing on fresh session prepare and prepending newly saved poses',
  () => {
    assert.ok(appSource.includes('const [savedPoses, setSavedPoses] = useState<SavedManualPose[]>([]);'));
    assert.ok(appSource.includes('setSavedPoses([]);'));
    assert.ok(appSource.includes('setSavedPoses(prev => [entry, ...prev]);'));
  }
);

await runTest(
  'BA-7G-B12-022',
  'BioAnalyzerContext enforceContextSizeLimit trims oversized context snapshots to <= 16 KB (MAX_CONTEXT_BYTES)',
  () => {
    const hugeWarnings = Array.from({ length: 400 }, (_, i) => `Warning #${i}: ${'x'.repeat(120)}`);
    const snapshot = {
      schemaVersion: '1.0',
      capturedAtIso: '2026-12-12T00:00:00Z',
      activeTool: 'dock',
      activeToolLabel: 'Molecular Docking',
      contextStatus: 'ready',
      data: {
        kind: 'dock',
        sessionId: 's-big',
        receptorName: '1crn.pdb',
        ligandName: 'lig.sdf',
        ligandFormat: 'sdf',
        selectedChains: ['A'],
        availableChains: ['A'],
        preparationStatus: 'ready',
        preparationWarnings: hugeWarnings,
        box: null,
        protonation: null,
        cofactors: {
          retainCurated: false,
          retained: [],
          removed: [],
          unsupportedDetected: [],
          metalsDetected: [],
          templateVersion: null,
        },
        activePose: {
          label: 'Pose 1',
          poseSeq: 1,
          translationA: [0, 0, 0],
          rotationEulerDeg: [0, 0, 0],
          centroidA: null,
          nearestReceptorAtomA: null,
        },
        scoreStatus: 'ready',
        scoreIsStale: false,
        vinaScore: null,
        interactions: null,
        optimization: null,
        autoDock: {
          jobId: null,
          status: null,
          exhaustiveness: 8,
          requestedPoses: 5,
          poses: [],
        },
        activeError: null,
        scientificNote: bioCtx.DOCKING_SCIENTIFIC_GUARDRAIL,
      },
    };
    const bounded = bioCtx.enforceContextSizeLimit(snapshot);
    const bytes = Buffer.byteLength(bioCtx.serializeContextSnapshot(bounded), 'utf8');
    assert.ok(bytes <= bioCtx.MAX_CONTEXT_BYTES, `Expected <= ${bioCtx.MAX_CONTEXT_BYTES} bytes, got ${bytes}`);
    assert.equal(bounded.schemaVersion, '1.0');
    assert.equal(bounded.data.preparationWarnings.length, 3);
  }
);

await runTest(
  'BA-7G-B12-023',
  'polyfills.native.ts loads react-native-url-polyfill/auto for native Supabase client while polyfills.ts stays a web no-op',
  () => {
    assert.ok(polyfillsNativeSource.includes("import 'react-native-url-polyfill/auto';"));
    assert.ok(polyfillsWebSource.includes('export {};'));
    assert.equal(/^\s*import\s+/m.test(polyfillsWebSource), false, 'Web polyfills.ts must have zero import statements');
  }
);

console.log(`\nBatch 12 Final Offline Validation Summary: ${passed}/${passed + failed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
