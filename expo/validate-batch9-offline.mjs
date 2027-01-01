/**
 * Batch 9 Offline Validation Suite (25 valid unique in-quota cases: BA-7G-B9-001..025)
 *
 * Categories covered (strictly within remaining original 14 category quotas, 0 overflow):
 *   - UI Validation (4):       BA-7G-B9-001 .. BA-7G-B9-004  (eliminates 4 Dup/Overlap slots -> 46/50)
 *   - Input Validation (1):    BA-7G-B9-005                  (eliminates 1 Dup/Overlap slot  -> 40/40 FULL)
 *   - Session Management (1):  BA-7G-B9-006                  (eliminates 1 Dup/Overlap slot  -> 13/20)
 *   - Regression (7):          BA-7G-B9-007 .. BA-7G-B9-013  (eliminates 7 Dup/Overlap slots -> 50/50 FULL)
 *   - Accessibility (1):       BA-7G-B9-014                  (fills final open slot          -> 20/20 FULL)
 *   - Responsive Design (1):   BA-7G-B9-015                  (fills final open slot          -> 20/20 FULL)
 *   - Forms (3):               BA-7G-B9-016 .. BA-7G-B9-018  (fills 3 open slots             -> 47/50)
 *   - CRUD Operations (3):     BA-7G-B9-019 .. BA-7G-B9-021  (fills 3 open slots             -> 35/50)
 *   - Authorization (2):       BA-7G-B9-022 .. BA-7G-B9-023  (fills 2 open slots             -> 17/40)
 *   - Navigation (2):          BA-7G-B9-024 .. BA-7G-B9-025  (fills 2 open slots             -> 25/30)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

const mutationAnimation = loadTsModule('src/services/mutationAnimation.ts');
const dockingViewer = loadTsModule('src/services/dockingViewer.ts');
const mutationApi = loadTsModule('src/services/mutationApi.ts', {
  '../lib/supabase': {
    supabase: {
      auth: { getSession: async () => ({ data: { session: null } }) },
    },
  },
});
const mutationTimeline = loadTsModule('src/services/mutationTimeline.ts', {
  './mutationApi': mutationApi,
});
const dockingApi = loadTsModule('src/services/dockingApi.ts', {
  './mutationApi': mutationApi,
  '../lib/supabase': {
    supabase: {
      auth: { getSession: async () => ({ data: { session: null } }) },
    },
  },
});

const appSource = fs.readFileSync(path.join(__dirname, 'App.tsx'), 'utf8');
const authScreenSource = fs.readFileSync(path.join(__dirname, 'src/auth/AuthScreen.tsx'), 'utf8');
const authProviderSource = fs.readFileSync(path.join(__dirname, 'src/auth/AuthProvider.tsx'), 'utf8');
const supabaseSource = fs.readFileSync(path.join(__dirname, 'src/lib/supabase.ts'), 'utf8');
const contextSource = fs.readFileSync(path.join(__dirname, 'src/context/BioAnalyzerContext.tsx'), 'utf8');

const SAMPLE_PDB_WT =
  'ATOM      1  N   ALA A  10      11.104  13.207  10.000  1.00 20.00           N\n' +
  'ATOM      2  CA  ALA A  10      12.560  13.300  10.000  1.00 20.00           C\nEND\n';
const SAMPLE_PDB_MUT =
  'ATOM      1  N   VAL A  10      11.104  13.207  10.000  1.00 20.00           N\n' +
  'ATOM      2  CA  VAL A  10      12.580  13.310  10.020  1.00 20.00           C\nEND\n';

function makeMutationResponse(overrides = {}) {
  return {
    mutation_id: 'mut-b9-001',
    requested_mutation: 'A:ALA10VAL',
    chain_id: 'A',
    residue_number: 10,
    insertion_code: '',
    wild_type_residue: 'ALA',
    mutant_residue: 'VAL',
    wild_type_pdb: SAMPLE_PDB_WT,
    mutant_pdb: SAMPLE_PDB_MUT,
    runtime_seconds: 1.4,
    clashes: {
      wild_type_before: 2,
      wild_type_after: 0,
      mutant_before: 4,
      mutant_after: 1,
    },
    protocol: {
      minimization_max_iterations: 100,
    },
    timeline_events: [
      { key: 'wt_prepared', label: 'WT prepared', status: 'completed', duration_ms: 120, completed_at: '2026-12-12T00:00:01Z' },
      { key: 'mutant_generated', label: 'Mutant generated', status: 'completed', duration_ms: 90, completed_at: '2026-12-12T00:00:02Z' },
      { key: 'local_environment_prepared', label: 'Local env', status: 'completed', duration_ms: 80, completed_at: '2026-12-12T00:00:03Z' },
      { key: 'energy_minimization_completed', label: 'Minimized', status: 'completed', duration_ms: 500, completed_at: '2026-12-12T00:00:04Z' },
      { key: 'metrics_calculated', label: 'Metrics', status: 'completed', duration_ms: 60, completed_at: '2026-12-12T00:00:05Z' },
    ],
    ...overrides,
  };
}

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
// UI VALIDATION (4 cases: BA-7G-B9-001 .. BA-7G-B9-004)
// =========================================================================

await runTest(
  'BA-7G-B9-001',
  'buildStructuralAnimationSequence distinguishes multi-frame intermediates from 2-frame endpoint fallback without fabricating coordinates',
  () => {
    const endpointSeq = mutationAnimation.buildStructuralAnimationSequence(
      makeMutationResponse({ animation_frames: undefined })
    );
    assert.equal(endpointSeq.frames.length, 2);
    assert.equal(endpointSeq.hasRealIntermediates, false);
    assert.equal(endpointSeq.mutationTransitionLabel, 'ALA10 → VAL10');
    assert.match(endpointSeq.protocolNote, /endpoint comparison only/i);
    assert.equal(endpointSeq.frames[0].pdb_text, SAMPLE_PDB_WT);
    assert.equal(endpointSeq.frames[1].pdb_text, SAMPLE_PDB_MUT);

    const multiSeq = mutationAnimation.buildStructuralAnimationSequence(
      makeMutationResponse({
        animation_frames: [
          { index: 5, label: 'WT', stage: 'wild_type', residue_name: 'ALA', iteration: 0, local_clashes: 0, description: 'WT', pdb_text: SAMPLE_PDB_WT },
          { index: 9, label: 'Step 25', stage: 'minimization_step', residue_name: 'VAL', iteration: 25, local_clashes: 2, description: 'Mid', pdb_text: SAMPLE_PDB_MUT },
          { index: 12, label: 'Final', stage: 'mutant_final', residue_name: 'VAL', iteration: 100, local_clashes: 1, description: 'End', pdb_text: SAMPLE_PDB_MUT },
        ],
      })
    );
    assert.equal(multiSeq.frames.length, 3);
    assert.equal(multiSeq.hasRealIntermediates, true);
    assert.deepEqual(multiSeq.frames.map((f) => f.index), [0, 1, 2]);
    assert.match(multiSeq.protocolNote, /OpenMM L-BFGS/i);
  }
);

await runTest(
  'BA-7G-B9-002',
  'buildMultiFrameMutantHTML safely escapes embedded PDB script tags and preserves chain/residue HUD target',
  () => {
    const frames = [
      {
        index: 0,
        label: 'WT',
        stage: 'wild_type',
        residue_name: 'ALA',
        iteration: 0,
        local_clashes: 0,
        description: 'WT',
        pdb_text: SAMPLE_PDB_WT + 'REMARK </script><script>alert(1)</script>\n',
      },
      {
        index: 1,
        label: 'Final',
        stage: 'mutant_final',
        residue_name: 'VAL',
        iteration: 100,
        local_clashes: 1,
        description: 'Final',
        pdb_text: SAMPLE_PDB_MUT,
      },
    ];
    const html = mutationAnimation.buildMultiFrameMutantHTML(frames, 'B', 42, 'ALA42 → VAL42', 99);
    assert.ok(html.includes('var TARGET_CHAIN = "B";'));
    assert.ok(html.includes('var TARGET_RESI = 42;'));
    assert.ok(html.includes('var currentIdx = 1;'), 'Out-of-range initial index must clamp to last frame');
    assert.ok(html.includes('ALA42 → VAL42'));
    assert.ok(!html.includes('</script><script>alert(1)'), 'Embedded closing script tags must be escaped');
    assert.ok(html.includes('<\\/script'), 'Escaped script sequence must be present');
  }
);

await runTest(
  'BA-7G-B9-003',
  'DockingTab tracks isScoreStale state and hides stale score display until fresh score returns',
  () => {
    assert.ok(appSource.includes('const [isScoreStale, setIsScoreStale] = useState(false);'));
    assert.ok(appSource.includes("const hasCurrentScore = Boolean(scoreResp && scoreStatus === 'ready' && !isScoreStale);"));
    assert.ok(appSource.includes("{(scoreStatus === 'scoring' || (isScoreStale && scoreStatus !== 'error')) && ("));
    assert.ok(appSource.includes("{scoreResp && scoreStatus === 'ready' && !isScoreStale && ("));
    assert.ok(contextSource.includes('DOCKING_SCIENTIFIC_GUARDRAIL'));
    assert.match(contextSource, /not experimental binding free energy/i);
  }
);

await runTest(
  'BA-7G-B9-004',
  'Mutant Viewer scientific guardrail explicitly disclaims ddG, pathogenicity, and MD trajectory equivalence',
  () => {
    assert.ok(contextSource.includes('MUTANT_SCIENTIFIC_GUARDRAIL'));
    assert.match(contextSource, /not a molecular dynamics trajectory/i);
    assert.match(contextSource, /do not establish folding stability \(ddG\), pathogenicity/i);
    assert.ok(appSource.includes('MUTANT_SCIENTIFIC_GUARDRAIL') || contextSource.includes('MUTANT_SCIENTIFIC_GUARDRAIL'));
  }
);

// =========================================================================
// INPUT VALIDATION (1 case: BA-7G-B9-005)
// =========================================================================

await runTest(
  'BA-7G-B9-005',
  'eulerXYZToMatrix produces proper SO(3) rotation (R^T*R=I, det=1) and applyRigidTransformToCoords preserves bond lengths',
  () => {
    const R = dockingViewer.eulerXYZToMatrix(37, -53, 121);
    assert.equal(R.length, 3);
    // Check orthogonality R^T * R = I
    for (let i = 0; i < 3; i += 1) {
      for (let j = 0; j < 3; j += 1) {
        const dot = R[0][i] * R[0][j] + R[1][i] * R[1][j] + R[2][i] * R[2][j];
        assert.ok(Math.abs(dot - (i === j ? 1 : 0)) < 1e-12, `R^T*R[${i}][${j}] = ${dot}`);
      }
    }
    // Check det(R) == +1 (proper rotation, no reflection / chirality inversion)
    const det =
      R[0][0] * (R[1][1] * R[2][2] - R[1][2] * R[2][1]) -
      R[0][1] * (R[1][0] * R[2][2] - R[1][2] * R[2][0]) +
      R[0][2] * (R[1][0] * R[2][1] - R[1][1] * R[2][0]);
    assert.ok(Math.abs(det - 1) < 1e-12, `det(R) must be +1, got ${det}`);

    // Empty coordinate list returns []
    assert.deepEqual(dockingViewer.applyRigidTransformToCoords([], [1, 2, 3], [10, 20, 30]), []);

    // Pairwise Euclidean distances invariant under arbitrary rigid translation + rotation
    const coords = [
      [0, 0, 0],
      [1.54, 0, 0],
      [2.05, 1.45, 0.3],
      [1.1, -0.9, 1.2],
    ];
    const transformed = dockingViewer.applyRigidTransformToCoords(coords, [4.2, -3.1, 7.8], [37, -53, 121]);
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (let i = 0; i < coords.length; i += 1) {
      for (let j = i + 1; j < coords.length; j += 1) {
        const d0 = dist(coords[i], coords[j]);
        const d1 = dist(transformed[i], transformed[j]);
        assert.ok(Math.abs(d0 - d1) < 1e-10, `Bond distance drift between atom ${i} and ${j}: ${d0} vs ${d1}`);
      }
    }
  }
);

// =========================================================================
// SESSION MANAGEMENT (1 case: BA-7G-B9-006)
// =========================================================================

await runTest(
  'BA-7G-B9-006',
  'Supabase client enables session persistence, auto-refresh, web-only URL detection, and native foreground refresh hooks',
  () => {
    const prevUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    try {
      process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example-project.supabase.co';
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'pk_test_public_publishable_demo_key';

      let capturedOpts = null;
      let appStateHandler = null;
      let startCalls = 0;
      let stopCalls = 0;

      loadTsModule('src/lib/supabase.ts', {
        './polyfills': {},
        './authStorage': { authStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } },
        'react-native': {
          Platform: { OS: 'android' },
          AppState: { addEventListener: (_evt, cb) => { appStateHandler = cb; } },
        },
        '@supabase/supabase-js': {
          createClient: (_url, _key, opts) => {
            capturedOpts = opts;
            return {
              auth: {
                startAutoRefresh: () => { startCalls += 1; },
                stopAutoRefresh: () => { stopCalls += 1; },
              },
            };
          },
        },
      });

      assert.equal(capturedOpts.auth.persistSession, true);
      assert.equal(capturedOpts.auth.autoRefreshToken, true);
      assert.equal(capturedOpts.auth.detectSessionInUrl, false, 'Native platform must disable URL session detection');
      assert.equal(typeof appStateHandler, 'function');
      appStateHandler('active');
      appStateHandler('background');
      assert.equal(startCalls, 1);
      assert.equal(stopCalls, 1);

      // Web platform enables detectSessionInUrl and skips AppState native listener
      let webOpts = null;
      let webAppStateBound = false;
      loadTsModule('src/lib/supabase.ts', {
        './polyfills': {},
        './authStorage': { authStorage: {} },
        'react-native': {
          Platform: { OS: 'web' },
          AppState: { addEventListener: () => { webAppStateBound = true; } },
        },
        '@supabase/supabase-js': {
          createClient: (_url, _key, opts) => {
            webOpts = opts;
            return { auth: { startAutoRefresh: () => {}, stopAutoRefresh: () => {} } };
          },
        },
      });
      assert.equal(webOpts.auth.detectSessionInUrl, true);
      assert.equal(webAppStateBound, false);
    } finally {
      if (prevUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
      else process.env.EXPO_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = prevKey;
    }
  }
);

// =========================================================================
// REGRESSION (7 cases: BA-7G-B9-007 .. BA-7G-B9-013)
// =========================================================================

await runTest(
  'BA-7G-B9-007',
  'supabase.ts throws explicit configuration error when env vars are missing and checkSupabaseConnection never leaks keys',
  async () => {
    const prevUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    const prevFetch = globalThis.fetch;
    try {
      delete process.env.EXPO_PUBLIC_SUPABASE_URL;
      delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
      assert.throws(
        () =>
          loadTsModule('src/lib/supabase.ts', {
            './polyfills': {},
            './authStorage': { authStorage: {} },
            'react-native': { Platform: { OS: 'web' }, AppState: { addEventListener: () => {} } },
            '@supabase/supabase-js': { createClient: () => ({}) },
          }),
        /Supabase is not configured/
      );

      process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example-project.supabase.co';
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'pk_test_non_secret_key';
      globalThis.fetch = async () => ({ ok: true, status: 200 });
      const mod = loadTsModule('src/lib/supabase.ts', {
        './polyfills': {},
        './authStorage': { authStorage: {} },
        'react-native': { Platform: { OS: 'web' }, AppState: { addEventListener: () => {} } },
        '@supabase/supabase-js': { createClient: () => ({}) },
      });
      const res = await mod.checkSupabaseConnection();
      assert.deepEqual(res, { ok: true, status: 200 });
      assert.equal(Object.keys(res).includes('apikey'), false);

      globalThis.fetch = async () => {
        throw new Error('offline');
      };
      const failRes = await mod.checkSupabaseConnection();
      assert.deepEqual(failRes, { ok: false, status: null, error: 'offline' });
    } finally {
      globalThis.fetch = prevFetch;
      if (prevUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL;
      else process.env.EXPO_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevKey === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = prevKey;
    }
  }
);

await runTest(
  'BA-7G-B9-008',
  'DebouncedPoseScorer aborts superseded requests and discards out-of-order stale pose_seq responses',
  async () => {
    const scorer = new dockingApi.DebouncedPoseScorer(0, 0);
    const scoredSeqs = [];
    const errors = [];
    let resolveSlow;

    // Schedule request #1 (slow, ignores abort to simulate late network arrival)
    const seq1 = scorer.schedule(
      (s) => ({ session_id: 's1', pose_seq: s, translation: [0, 0, 0], rotation_euler_deg: [0, 0, 0] }),
      (req) =>
        new Promise((resolve) => {
          resolveSlow = () => resolve({ pose_seq: req.pose_seq, latency_ms: 45, total_kcal_mol: -5.0 });
        }),
      {
        onScoringStart: () => {},
        onScored: (r) => scoredSeqs.push(r.pose_seq),
        onError: (e) => errors.push(e),
      },
      true
    );

    // Schedule request #2 (fast, supersedes #1)
    const seq2 = scorer.schedule(
      (s) => ({ session_id: 's1', pose_seq: s, translation: [1, 0, 0], rotation_euler_deg: [0, 0, 0] }),
      async (req) => ({ pose_seq: req.pose_seq, latency_ms: 12, total_kcal_mol: -7.2 }),
      {
        onScoringStart: () => {},
        onScored: (r) => scoredSeqs.push(r.pose_seq),
        onError: (e) => errors.push(e),
      },
      true
    );

    assert.equal(seq1, 1);
    assert.equal(seq2, 2);
    await new Promise((r) => setTimeout(r, 15));
    // Now resolve the stale #1 response AFTER #2 already completed
    resolveSlow();
    await new Promise((r) => setTimeout(r, 15));

    assert.deepEqual(scoredSeqs, [2], 'Stale pose_seq=1 response must be discarded after pose_seq=2 was accepted');
    assert.equal(errors.length, 0);
    assert.equal(scorer.getLatestSeq(), 2);
  }
);

await runTest(
  'BA-7G-B9-009',
  'buildInteractiveDockingHTML renders dragOverlay, binding box geometry, and escapes ligand script injection',
  () => {
    const html = dockingViewer.buildInteractiveDockingHTML(
      SAMPLE_PDB_WT,
      'REMARK </script><script>x()</script>\nATOM 1 C LIG A 1 0 0 0\n',
      'pdbqt',
      { center: [1, 2, 3], size: [20, 20, 20] }
    );
    assert.ok(html.includes('<div id="dragOverlay"></div>'));
    assert.ok(html.includes('function drawBox(box)'));
    assert.ok(html.includes('var INIT_FMT = "pdb";'), 'pdbqt must map to pdb format for 3Dmol');
    assert.ok(html.includes('"center":[1,2,3]'));
    assert.ok(!html.includes('</script><script>x()'));
  }
);

await runTest(
  'BA-7G-B9-010',
  'mutationTimeline transitions accurately across selected -> started -> succeeded, failed (validation vs backend), and cancelled',
  () => {
    const uploaded = mutationTimeline.markStructureUploaded('1crn.pdb', 46, '2026-12-12T00:00:00Z');
    const selected = mutationTimeline.markParamsSelected(uploaded, 'A:ALA10VAL', '2026-12-12T00:00:01Z');
    assert.equal(selected.find((s) => s.key === 'mutation_params_validated').status, 'completed');
    assert.equal(selected.find((s) => s.key === 'wt_prepared').status, 'pending');

    const started = mutationTimeline.markMutationRequestStarted(selected, 'A:ALA10VAL', '2026-12-12T00:00:02Z');
    assert.equal(started.find((s) => s.key === 'wt_prepared').status, 'active');
    assert.equal(started.find((s) => s.key === 'mutant_generated').status, 'pending');

    const succeeded = mutationTimeline.markMutationRequestSucceeded(started, makeMutationResponse(), '2026-12-12T00:00:06Z');
    assert.ok(succeeded.every((s) => s.status === 'completed'));

    const failedVal = mutationTimeline.markMutationRequestFailed(started, 'validation', 'Invalid chain', '2026-12-12T00:00:03Z');
    assert.equal(failedVal.find((s) => s.key === 'mutation_params_validated').status, 'failed');
    assert.equal(failedVal.find((s) => s.key === 'wt_prepared').status, 'pending');

    const cancelled = mutationTimeline.markMutationRequestCancelled(started, '2026-12-12T00:00:03Z');
    assert.equal(cancelled.find((s) => s.key === 'wt_prepared').status, 'cancelled');
    assert.equal(cancelled.find((s) => s.key === 'mutant_generated').status, 'pending');
  }
);

await runTest(
  'BA-7G-B9-011',
  'validate-config.mjs rejects localhost BASE_URL and non-https production API URL in isolated subprocess',
  () => {
    const res = spawnSync(process.execPath, [path.join(__dirname, 'scripts/validate-config.mjs'), '--production', '--require-live-url'], {
      cwd: __dirname,
      env: {
        PATH: process.env.PATH,
        EXPO_PUBLIC_SUPABASE_URL: 'https://demo-project.supabase.co',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'pk_test_public_key_value',
        EXPO_PUBLIC_API_URL: 'http://localhost:8000',
        BASE_URL: 'http://localhost:8081',
      },
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0, 'validate-config.mjs must fail on localhost production URLs');
    const combined = `${res.stdout}\n${res.stderr}`;
    assert.match(combined, /EXPO_PUBLIC_API_URL must be a publicly accessible https:\/\//);
    assert.match(combined, /BASE_URL must be a live https:\/\//);
  }
);

await runTest(
  'BA-7G-B9-012',
  'scan-bundle-secrets.mjs passes cleanly on current repository source files with zero secret exposures',
  () => {
    const res = spawnSync(process.execPath, [path.join(__dirname, 'scripts/scan-bundle-secrets.mjs')], {
      cwd: __dirname,
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, `scan-bundle-secrets.mjs failed: ${res.stderr || res.stdout}`);
    assert.match(res.stdout, /\[PASS\] No exposed secrets/);
  }
);

await runTest(
  'BA-7G-B9-013',
  'App.tsx contains no legacy fake coordinate-jitter applyMutation or RESIDUE_BULK helpers',
  () => {
    assert.equal(/\bfunction\s+applyMutation\b/.test(appSource), false, 'Legacy fake applyMutation must not exist in App.tsx');
    assert.equal(/\bRESIDUE_BULK\b/.test(appSource), false, 'Legacy RESIDUE_BULK table must not exist in App.tsx');
  }
);

// =========================================================================
// ACCESSIBILITY (1 case: BA-7G-B9-014)
// =========================================================================

await runTest(
  'BA-7G-B9-014',
  'AuthScreen exposes ARIA tab roles/states, polite live-region banners, and >=14px readable input/submit typography',
  () => {
    assert.ok(authScreenSource.includes('accessibilityRole="tab"'));
    assert.ok(authScreenSource.includes('accessibilityState={{ selected: mode === m }}'));
    assert.ok(authScreenSource.includes('aria-selected={mode === m}'));
    assert.ok(authScreenSource.includes('accessibilityLiveRegion="polite"'));
    assert.match(authScreenSource, /input:\s*\{[^}]*fontSize:\s*14/s);
    assert.match(authScreenSource, /submitText:\s*\{[^}]*fontSize:\s*15/s);
  }
);

// =========================================================================
// RESPONSIVE DESIGN (1 case: BA-7G-B9-015)
// =========================================================================

await runTest(
  'BA-7G-B9-015',
  'AuthScreen wraps form in KeyboardAvoidingView + ScrollView with keyboardShouldPersistTaps and maxWidth 420 centered card',
  () => {
    assert.ok(authScreenSource.includes('<KeyboardAvoidingView'));
    assert.ok(authScreenSource.includes('keyboardShouldPersistTaps="handled"'));
    assert.match(authScreenSource, /card:\s*\{[^}]*width:\s*'100%',\s*maxWidth:\s*420/s);
    assert.match(authScreenSource, /scroll:\s*\{[^}]*flexGrow:\s*1,\s*justifyContent:\s*'center',\s*alignItems:\s*'center'/s);
  }
);

// =========================================================================
// FORMS (3 cases: BA-7G-B9-016 .. BA-7G-B9-018)
// =========================================================================

await runTest(
  'BA-7G-B9-016',
  'DockingTab exposes local optimization form controls (optimize, accept, reject) with explicit testIDs',
  () => {
    assert.ok(appSource.includes('testID="docking-optimize-button"'));
    assert.ok(appSource.includes('testID="docking-accept-optimized-button"'));
    assert.ok(appSource.includes('testID="docking-reject-optimized-button"'));
  }
);

await runTest(
  'BA-7G-B9-017',
  'DockingTab exposes AutoDock execution lifecycle form controls (run, cancel, resume-poll, retry-score)',
  () => {
    assert.ok(appSource.includes('testID="docking-run-autodock-button"'));
    assert.ok(appSource.includes('testID="docking-cancel-autodock-button"'));
    assert.ok(appSource.includes('testID="docking-resume-poll-button"'));
    assert.ok(appSource.includes('testID="docking-retry-score-button"'));
  }
);

await runTest(
  'BA-7G-B9-018',
  'MutantViewerTab exposes execution cancel and paginated history refresh/load-more controls',
  () => {
    assert.ok(appSource.includes('testID="mutant-cancel-button"'));
    assert.ok(appSource.includes('testID="mutant-history-refresh-button"'));
    assert.ok(appSource.includes('testID="mutant-history-load-more-button"'));
  }
);

// =========================================================================
// CRUD OPERATIONS (3 cases: BA-7G-B9-019 .. BA-7G-B9-021)
// =========================================================================

await runTest(
  'BA-7G-B9-019',
  'MutantViewerTab exposes per-row history reopen and delete CRUD actions keyed by record ID',
  () => {
    assert.ok(appSource.includes('testID={`mutant-history-reopen-${row.id}`}'));
    assert.ok(appSource.includes('testID={`mutant-history-delete-${row.id}`}'));
  }
);

await runTest(
  'BA-7G-B9-020',
  'DockingTab exposes per-pose load-for-drag and saved-pose load actions keyed by pose rank and saved ID',
  () => {
    assert.ok(appSource.includes('testID={`docking-pose-load-drag-${pose.rank}`}'));
    assert.ok(appSource.includes('testID={`docking-saved-pose-load-${sp.id}`}'));
  }
);

await runTest(
  'BA-7G-B9-021',
  'BioAnalyzerContext stores per-tool snapshots independently and enforces 16 KB context byte cap',
  () => {
    assert.ok(contextSource.includes('export const MAX_CONTEXT_BYTES = 16 * 1024;'));
    assert.ok(contextSource.includes('publishToolContext'));
    assert.ok(contextSource.includes("mutant: { key: 'mutant', label: 'Mutant Viewer', supportsDetailedContext: true }"));
    assert.ok(contextSource.includes("dock: { key: 'dock', label: 'Molecular Docking', supportsDetailedContext: true }"));
  }
);

// =========================================================================
// AUTHORIZATION (2 cases: BA-7G-B9-022 .. BA-7G-B9-023)
// =========================================================================

await runTest(
  'BA-7G-B9-022',
  'validate-config.mjs rejects privileged server key markers inside EXPO_PUBLIC_SUPABASE_ANON_KEY',
  () => {
    const forbiddenMarker = ['service', 'role'].join('_');
    const res = spawnSync(process.execPath, [path.join(__dirname, 'scripts/validate-config.mjs')], {
      cwd: __dirname,
      env: {
        PATH: process.env.PATH,
        EXPO_PUBLIC_SUPABASE_URL: 'https://demo-project.supabase.co',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: `eyJ.${forbiddenMarker}.invalid`,
      },
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0, 'validate-config.mjs must reject privileged key markers in frontend anon key');
    assert.match(res.stderr, /FORBIDDEN in frontend/);
    assert.ok(supabaseSource.includes('EXPO_PUBLIC_SUPABASE_ANON_KEY'));
  }
);

await runTest(
  'BA-7G-B9-023',
  'AuthProvider subscribes to onAuthStateChange, uses local-scope signOut, and unsubscribes on unmount',
  () => {
    assert.ok(authProviderSource.includes('supabase.auth.onAuthStateChange'));
    assert.ok(authProviderSource.includes('listener.subscription.unsubscribe()'));
    assert.ok(authProviderSource.includes("supabase.auth.signOut({ scope: 'local' })"));
    assert.ok(authProviderSource.includes('data.user.identities.length === 0'));
  }
);

// =========================================================================
// NAVIGATION (2 cases: BA-7G-B9-024 .. BA-7G-B9-025)
// =========================================================================

await runTest(
  'BA-7G-B9-024',
  'App.tsx renders all 15 tool views through mutually exclusive tab === key branches',
  () => {
    const expectedBranches = [
      "tab === 'gc' && <GCTab />",
      "tab === 'rc' && <RCTab />",
      "tab === 'trans' && <TranslateTab />",
      "tab === 'align' && <AlignTab />",
      "tab === 're' && <RETab />",
      "tab === 'orf' && <ORFTab />",
      "tab === 'primer' && <PrimerTab />",
      "tab === 'codon' && <CodonTab />",
      "tab === 'mw' && <MWTab />",
      "tab === 'fasta' && <FastaTab />",
      "tab === 'pdb' && <PDBTab />",
      "tab === 'motif' && <MotifTab />",
      "tab === 'phylo' && <PhyloTab />",
      "tab === 'mutant' && <MutantViewerTab />",
      "tab === 'dock' && <DockingTab />",
    ];
    for (const branch of expectedBranches) {
      assert.ok(appSource.includes(branch), `Missing exclusive tab branch: ${branch}`);
    }
  }
);

await runTest(
  'BA-7G-B9-025',
  'App.tsx closes Advanced Tools dropdown on primary tab switch, advanced item press, close button, and backdrop press',
  () => {
    const matches = appSource.match(/setDropdownOpen\(false\)/g) || [];
    assert.ok(matches.length >= 4, `Expected >=4 setDropdownOpen(false) handlers, found ${matches.length}`);
    assert.ok(appSource.includes('testID="nav-advanced-close" onPress={() => setDropdownOpen(false)}'));
    assert.ok(appSource.includes('onPress={() => { setTab(t.key as ToolKey); setDropdownOpen(false); }}'));
  }
);

console.log(`\nBatch 9 Offline Validation Summary: ${passed}/${passed + failed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
