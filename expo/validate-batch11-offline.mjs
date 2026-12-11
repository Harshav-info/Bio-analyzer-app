/**
 * Batch 11 Offline Validation Suite (25 valid unique in-quota cases: BA-7G-B11-001..025)
 *
 * Categories covered (strictly within the 4 remaining open quotas, 0 overflow):
 *   - Session Management (4):  BA-7G-B11-001 .. BA-7G-B11-004  (16 -> 20/20 FULL)
 *   - CRUD Operations (7):     BA-7G-B11-005 .. BA-7G-B11-011  (39 -> 46/50)
 *   - Authentication (7):      BA-7G-B11-012 .. BA-7G-B11-018  (27 -> 34/40)
 *   - Authorization (7):       BA-7G-B11-019 .. BA-7G-B11-025  (20 -> 27/40)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

const authErrors = loadTsModule('src/auth/authErrors.ts');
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
const mutationTimeline = loadTsModule('src/services/mutationTimeline.ts', {
  './mutationApi': mutationApi,
});
const mutationPersistence = loadTsModule('src/services/mutationPersistence.ts', {
  '../lib/supabase': { supabase: {} },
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

const authScreenSource = fs.readFileSync(path.join(__dirname, 'src/auth/AuthScreen.tsx'), 'utf8');
const authProviderSource = fs.readFileSync(path.join(__dirname, 'src/auth/AuthProvider.tsx'), 'utf8');
const historyMigrationSql = fs.readFileSync(
  path.join(__dirname, 'supabase/migrations/20261210_mutation_history.sql'),
  'utf8'
);
const storageMigrationSql = fs.readFileSync(
  path.join(__dirname, 'supabase/migrations/20261210_02_mutation_storage.sql'),
  'utf8'
);

const SAMPLE_WT_PDB =
  'ATOM      1  N   ALA A  10      11.104  13.207  10.000  1.00 20.00           N\n' +
  'ATOM      2  CA  ALA A  10      12.560  13.300  10.000  1.00 20.00           C\nEND\n';
const SAMPLE_MUT_PDB =
  'ATOM      1  N   VAL A  10      11.104  13.207  10.000  1.00 20.00           N\n' +
  'ATOM      2  CA  VAL A  10      12.580  13.310  10.020  1.00 20.00           C\nEND\n';

function makeMutationResponse(overrides = {}) {
  return {
    status: 'completed',
    mutation_id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    requested_mutation: 'A:ALA10VAL',
    chain_id: 'A',
    residue_number: 10,
    insertion_code: '',
    wild_type_residue: 'ALA',
    mutant_residue: 'VAL',
    expected_sidechain_present: true,
    mutant_residue_heavy_atoms: ['CB', 'CG1', 'CG2'],
    wild_type_pdb: SAMPLE_WT_PDB,
    mutant_pdb: SAMPLE_MUT_PDB,
    local_shell_residue_count: 14,
    neighbor_counts: { radius_angstrom: 5.0, wild_type: 6, mutant: 7 },
    local_backbone_rmsd_angstrom: 0.12,
    local_heavy_atom_rmsd_angstrom: 0.41,
    distant_backbone: {
      wild_type_rmsd_angstrom: 0.02,
      wild_type_max_disp_angstrom: 0.05,
      mutant_rmsd_angstrom: 0.03,
      mutant_max_disp_angstrom: 0.06,
    },
    clashes: { cutoff_angstrom: 2.2, wild_type_before: 1, wild_type_after: 0, mutant_before: 3, mutant_after: 0 },
    missing_atoms_and_residues: {
      wild_type_missing_residues: 0,
      wild_type_missing_atoms: 0,
      mutant_missing_residues: 0,
      mutant_missing_atoms: 0,
    },
    protocol: {
      platform: 'CPU',
      force_field_files: ['amber14-all.xml'],
      solvent_model: 'implicit/gbn2',
      local_shell_radius_angstrom: 8.0,
      restraint_force_constant_kj_mol_nm2: 1000,
      restrained_atom_selection: 'distant_backbone',
      minimization_tolerance_kj_mol_nm: 10,
      minimization_max_iterations: 100,
    },
    runtime_seconds: 1.8,
    disclaimer: 'Restrained minimization only.',
    timeline_events: [],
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
// SESSION MANAGEMENT (4 cases: BA-7G-B11-001 .. BA-7G-B11-004 -> 20/20 FULL)
// =========================================================================

await runTest(
  'BA-7G-B11-001',
  'dockingApi silently calls refreshSession when getSession has no token and throws 401 isAuth if refresh fails',
  async () => {
    let refreshCount = 0;
    const dockRefresh = loadTsModule('src/services/dockingApi.ts', {
      './mutationApi': mutationApi,
      '../lib/supabase': {
        supabase: {
          auth: {
            getSession: async () => ({ data: { session: null }, error: null }),
            refreshSession: async () => {
              refreshCount += 1;
              return { data: { session: { access_token: 'dock-refreshed-tok' } }, error: null };
            },
          },
        },
      },
    });
    let seenAuth = '';
    await dockRefresh.getDockingJob('j-9', {
      baseUrl: 'https://api.example.org',
      fetchImpl: async (_u, init) => {
        seenAuth = init.headers.Authorization;
        return { ok: true, status: 200, json: async () => ({ job_id: 'j-9', status: 'running' }) };
      },
    });
    assert.equal(refreshCount, 1);
    assert.equal(seenAuth, 'Bearer dock-refreshed-tok');

    await assert.rejects(
      () =>
        dockingApi.getDockingJob('j-9', {
          baseUrl: 'https://api.example.org',
          fetchImpl: async () => {
            throw new Error('fetch must not run when session and refresh both fail');
          },
        }),
      (e) => e.isAuth === true && e.status === 401
    );
  }
);

await runTest(
  'BA-7G-B11-002',
  'AuthProvider restores session via getSession, clears initializing on error, and guards unmount state updates',
  () => {
    assert.ok(authProviderSource.includes('let mounted = true;'));
    assert.ok(authProviderSource.includes('supabase.auth\n      .getSession()') || authProviderSource.includes('getSession()'));
    assert.ok(authProviderSource.includes('if (!mounted) return;'));
    assert.ok(authProviderSource.includes('if (mounted) setInitializing(false);'));
    assert.ok(authProviderSource.includes('mounted = false;'));
  }
);

await runTest(
  'BA-7G-B11-003',
  'BioAnalyzerContext sanitizeContextString redacts Bearer tokens and JWT-shaped strings before serialization',
  () => {
    const fakeJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEF1234567890';
    const cleanedJwt = bioCtx.sanitizeContextString(`Header ${fakeJwt} end`);
    assert.ok(!cleanedJwt.includes(fakeJwt), 'JWT token must be redacted from context strings');

    const cleanedBearer = bioCtx.sanitizeContextString('Authorization: Bearer super_secret_session_token_9876543210');
    assert.ok(!cleanedBearer.includes('super_secret_session_token_9876543210'), 'Bearer token must be redacted');

    assert.equal(bioCtx.sanitizeContextString('   '), null);
    assert.equal(bioCtx.sanitizeContextString(null), null);
  }
);

await runTest(
  'BA-7G-B11-004',
  'AuthProvider scopes emailRedirectTo strictly to web platform with window guard so native auth never crashes',
  () => {
    assert.ok(
      authProviderSource.includes(
        "Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : undefined"
      )
    );
  }
);

// =========================================================================
// CRUD OPERATIONS (7 cases: BA-7G-B11-005 .. BA-7G-B11-011 -> 46/50)
// =========================================================================

await runTest(
  'BA-7G-B11-005',
  'generateUuidV4 and ensureUuid preserve valid UUIDs and generate RFC-4122 v4 UUIDs for missing/malformed inputs',
  () => {
    const validUuid = '123e4567-e89b-42d3-a456-426614174000';
    assert.equal(mutationPersistence.ensureUuid(validUuid), validUuid);

    const generated1 = mutationPersistence.ensureUuid('not-a-uuid');
    const generated2 = mutationPersistence.generateUuidV4();
    const uuidV4Re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    assert.match(generated1, uuidV4Re);
    assert.match(generated2, uuidV4Re);
    assert.notEqual(generated1, generated2);
  }
);

await runTest(
  'BA-7G-B11-006',
  'saveCompletedMutationToSupabase skips animation_frames upload and sets frame_count=2 when animation_frames is omitted',
  async () => {
    const uploaded = [];
    let inserted = null;
    const mockClient = {
      storage: {
        from: () => ({
          upload: async (p) => {
            uploaded.push(p);
            return { error: null };
          },
          remove: async () => ({ error: null }),
        }),
      },
      from: () => ({
        insert: (row) => {
          inserted = row;
          return {
            select: () => ({
              single: async () => ({ data: row, error: null }),
            }),
          };
        },
      }),
    };

    const resp = makeMutationResponse({ animation_frames: undefined });
    const row = await mutationPersistence.saveCompletedMutationToSupabase('u-7', '1crn.pdb', resp, {
      client: mockClient,
    });
    assert.equal(uploaded.length, 2, 'Only WT and Mutant PDBs should be uploaded when animation_frames is absent');
    assert.equal(inserted.animation_frames_path, null);
    assert.equal(inserted.frame_count, 2);
    assert.equal(row.structure_identifier, '1CRN');
  }
);

await runTest(
  'BA-7G-B11-007',
  'loadSavedMutationResult rejects missing file references, download errors, and corrupted PDB payloads lacking ATOM records',
  async () => {
    await assert.rejects(
      () =>
        mutationPersistence.loadSavedMutationResult({
          status: 'completed',
          wt_pdb_path: null,
          mutant_pdb_path: 'u/m/mutant.pdb',
          metrics: {},
          protocol: {},
        }),
      /missing required structural file references/
    );

    const baseRow = {
      id: 'r-corrupt',
      status: 'completed',
      chain_id: 'A',
      residue_number: 10,
      insertion_code: '',
      wild_type_residue: 'ALA',
      target_amino_acid: 'VAL',
      storage_bucket: 'mutation-structures',
      wt_pdb_path: 'u/r/wt.pdb',
      mutant_pdb_path: 'u/r/mut.pdb',
      animation_frames_path: null,
      metrics: { expected_sidechain_present: true },
      protocol: makeMutationResponse().protocol,
      timeline_events: [],
    };

    const failDownloadClient = {
      storage: {
        from: () => ({
          download: async () => ({ data: null, error: { message: 'Not found' } }),
        }),
      },
    };
    await assert.rejects(
      () => mutationPersistence.loadSavedMutationResult(baseRow, failDownloadClient),
      /Wild-Type PDB file could not be downloaded/
    );

    const corruptPdbClient = {
      storage: {
        from: () => ({
          download: async () => ({ data: { text: async () => 'CORRUPT_HEADER_ONLY\nEND\n' }, error: null }),
        }),
      },
    };
    await assert.rejects(
      () => mutationPersistence.loadSavedMutationResult(baseRow, corruptPdbClient),
      /appear empty or corrupted/
    );
  }
);

await runTest(
  'BA-7G-B11-008',
  'deleteSavedMutationRecord aborts without touching Storage if DB delete fails and tolerates Storage cleanup errors',
  async () => {
    let storageTouched = false;
    const dbFailClient = {
      from: () => ({
        delete: () => ({
          eq: async () => ({ error: { message: 'RLS denied' } }),
        }),
      }),
      storage: {
        from: () => ({
          remove: async () => {
            storageTouched = true;
            return { error: null };
          },
        }),
      },
    };
    const row = {
      id: 'r-del',
      storage_bucket: 'mutation-structures',
      wt_pdb_path: 'u/r/wt.pdb',
      mutant_pdb_path: 'u/r/mut.pdb',
      animation_frames_path: null,
    };
    await assert.rejects(
      () => mutationPersistence.deleteSavedMutationRecord(row, dbFailClient),
      /Could not delete mutation record: RLS denied/
    );
    assert.equal(storageTouched, false, 'Storage must not be modified if DB delete fails');

    const storageFailClient = {
      from: () => ({
        delete: () => ({
          eq: async () => ({ error: null }),
        }),
      }),
      storage: {
        from: () => ({
          remove: async () => {
            throw new Error('transient storage error');
          },
        }),
      },
    };
    await assert.doesNotReject(() => mutationPersistence.deleteSavedMutationRecord(row, storageFailClient));
  }
);

await runTest(
  'BA-7G-B11-009',
  'prependHistoryRecord deduplicates by ID, places newest record first, and enforces maxItems cap',
  () => {
    const r1 = { id: 'a', status: 'completed' };
    const r2 = { id: 'b', status: 'completed' };
    const r3 = { id: 'c', status: 'failed' };
    const updatedA = { id: 'a', status: 'cancelled' };

    let list = mutationTimeline.prependHistoryRecord([], r1, 2);
    list = mutationTimeline.prependHistoryRecord(list, r2, 2);
    list = mutationTimeline.prependHistoryRecord(list, r3, 2);
    assert.deepEqual(list.map((x) => x.id), ['c', 'b'], 'Cap maxItems=2 must evict oldest entry');

    list = mutationTimeline.prependHistoryRecord([r1, r2], updatedA, 5);
    assert.deepEqual(list.map((x) => x.id), ['a', 'b'], 'Duplicate ID must be deduplicated and moved to front');
    assert.equal(list[0].status, 'cancelled');
  }
);

await runTest(
  'BA-7G-B11-010',
  'MutationWorkflowController rejects concurrent runs, aborts via cancel(), and resets isRunning() cleanly in finally',
  async () => {
    const ctrl = new mutationTimeline.MutationWorkflowController();
    const payload = {
      pdb_text: SAMPLE_WT_PDB,
      chain_id: 'A',
      residue_number: 10,
      insertion_code: '',
      expected_wild_type: 'ALA',
      target_amino_acid: 'VAL',
    };

    assert.equal(ctrl.cancel(), false, 'cancel() returns false when idle');

    let finishFirst;
    const p1 = ctrl.run('1crn.pdb', payload, (_req, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new mutationApi.MutationApiError('cancelled', 'Aborted')));
        finishFirst = () => resolve(makeMutationResponse());
      })
    );

    assert.equal(ctrl.isRunning(), true);
    const concurrent = await ctrl.run('1crn.pdb', payload, async () => makeMutationResponse());
    assert.equal(concurrent.accepted, false, 'Concurrent run must be rejected while first run is active');

    assert.equal(ctrl.cancel(), true);
    const res1 = await p1;
    assert.equal(res1.accepted, true);
    assert.equal(res1.error.kind, 'cancelled');
    assert.equal(ctrl.isRunning(), false, 'isRunning() must reset to false after cancellation');
    assert.equal(ctrl.getHistory()[0].status, 'cancelled');
    assert.equal(typeof finishFirst, 'function');
  }
);

await runTest(
  'BA-7G-B11-011',
  'mutation_history SQL schema enforces auth.users cascade FK, status check constraint, updated_at trigger, and user-scoped indexes',
  () => {
    assert.ok(historyMigrationSql.includes('user_id uuid not null references auth.users (id) on delete cascade'));
    assert.ok(historyMigrationSql.includes("check (status in ('completed', 'failed', 'cancelled'))"));
    assert.ok(historyMigrationSql.includes('create index if not exists idx_mutation_history_user_created'));
    assert.ok(historyMigrationSql.includes('create trigger trg_mutation_history_updated_at'));
  }
);

// =========================================================================
// AUTHENTICATION (7 cases: BA-7G-B11-012 .. BA-7G-B11-018 -> 34/40)
// =========================================================================

await runTest(
  'BA-7G-B11-012',
  'AuthScreen EMAIL_RE validates standard emails, rejects malformed inputs, and submit normalizes email with trim().toLowerCase()',
  () => {
    const m = authScreenSource.match(/const EMAIL_RE = (\/[^/]+\/);/);
    assert.ok(m, 'EMAIL_RE must exist in AuthScreen.tsx');
    const emailRe = eval(m[1]);
    assert.equal(emailRe.test('qa.user@bioanalyzer.org'), true);
    assert.equal(emailRe.test('user+tag@sub.domain.co'), true);
    assert.equal(emailRe.test('missing-at.com'), false);
    assert.equal(emailRe.test('bad @space.com'), false);
    assert.equal(emailRe.test('user@nodot'), false);
    assert.equal(emailRe.test(''), false);
    assert.ok(authScreenSource.includes('const cleanEmail = email.trim().toLowerCase();'));
  }
);

await runTest(
  'BA-7G-B11-013',
  'AuthScreen switchMode clears banner, resendEmail, password, and confirm to prevent credential or error carryover',
  () => {
    assert.match(
      authScreenSource,
      /const switchMode = \(next: Mode\) => \{[\s\S]*?setMode\(next\);[\s\S]*?setBanner\(null\);[\s\S]*?setResendEmail\(null\);[\s\S]*?setPassword\(''\);[\s\S]*?setConfirm\(''\);[\s\S]*?\};/
    );
  }
);

await runTest(
  'BA-7G-B11-014',
  'AuthScreen submit prevents double-submission and reacts to needsConfirmation and suggestLogin auth error flags',
  () => {
    assert.ok(authScreenSource.includes('if (submitting) return;'));
    assert.ok(authScreenSource.includes('if (res.error.needsConfirmation) setResendEmail(cleanEmail);'));
    assert.ok(authScreenSource.includes("if (res.error.suggestLogin) setMode('login');"));
  }
);

await runTest(
  'BA-7G-B11-015',
  'AuthScreen confirmation_required flow switches to login mode, clears passwords, sets resendEmail, and shows info banner',
  () => {
    assert.match(
      authScreenSource,
      /res\.status === 'confirmation_required'[\s\S]*?setResendEmail\(res\.email\);[\s\S]*?setMode\('login'\);[\s\S]*?setPassword\(''\);[\s\S]*?setConfirm\(''\);/
    );
  }
);

await runTest(
  'BA-7G-B11-016',
  'AuthScreen resendConfirmation handler guards against concurrent resends and updates info/error banner cleanly',
  () => {
    assert.ok(authScreenSource.includes('if (!resendEmail || resending) return;'));
    assert.ok(authScreenSource.includes('const { error } = await resendConfirmation(resendEmail);'));
    assert.ok(authScreenSource.includes('Confirmation email re-sent to ${resendEmail}.'));
  }
);

await runTest(
  'BA-7G-B11-017',
  'AuthProvider signUp detects Supabase silent duplicate-email response (empty identities array) and suggests login',
  () => {
    assert.ok(authProviderSource.includes('Array.isArray(data.user.identities) && data.user.identities.length === 0'));
    assert.ok(authProviderSource.includes('suggestLogin: true'));
  }
);

await runTest(
  'BA-7G-B11-018',
  'toFriendlyAuthError matches raw lowercase messages without error codes and falls back safely for unknown errors',
  () => {
    assert.equal(
      authErrors.toFriendlyAuthError({ message: 'Invalid login credentials' }).message,
      'Incorrect email or password.'
    );
    assert.equal(authErrors.toFriendlyAuthError({ message: 'Email not confirmed' }).needsConfirmation, true);
    assert.equal(authErrors.toFriendlyAuthError({ message: 'User already registered' }).suggestLogin, true);
    assert.match(authErrors.toFriendlyAuthError({ message: 'TypeError: Failed to fetch' }).message, /Network error/);
    assert.equal(authErrors.toFriendlyAuthError({}).message, 'Something went wrong. Please try again.');
  }
);

// =========================================================================
// AUTHORIZATION (7 cases: BA-7G-B11-019 .. BA-7G-B11-025 -> 27/40)
// =========================================================================

await runTest(
  'BA-7G-B11-019',
  'mutation_history SQL migration enables RLS, revokes all anon privileges, and grants table access only to authenticated role',
  () => {
    assert.ok(historyMigrationSql.includes('alter table public.mutation_history enable row level security;'));
    assert.ok(historyMigrationSql.includes('revoke all on public.mutation_history from anon;'));
    assert.ok(historyMigrationSql.includes('grant select, insert, update, delete on public.mutation_history to authenticated;'));
  }
);

await runTest(
  'BA-7G-B11-020',
  'mutation_history SQL migration enforces auth.uid() = user_id across all four RLS policies (SELECT, INSERT, UPDATE, DELETE)',
  () => {
    for (const op of ['for select', 'for insert', 'for update', 'for delete']) {
      assert.ok(historyMigrationSql.includes(op), `Missing RLS policy ${op} on public.mutation_history`);
    }
    const uidChecks = historyMigrationSql.match(/auth\.uid\(\)\s*=\s*user_id/g) || [];
    assert.ok(uidChecks.length >= 5, `Expected >=5 auth.uid() = user_id checks (USING/WITH CHECK), found ${uidChecks.length}`);
  }
);

await runTest(
  'BA-7G-B11-021',
  'mutation-structures Storage bucket is configured strictly private (public=false) with 10 MB cap and PDB/JSON/text MIME allowlist',
  () => {
    assert.ok(storageMigrationSql.includes("'mutation-structures'"));
    assert.ok(storageMigrationSql.includes('public = false'));
    assert.ok(storageMigrationSql.includes('10485760'));
    assert.ok(storageMigrationSql.includes("array['text/plain', 'application/json', 'chemical/x-pdb']"));
  }
);

await runTest(
  'BA-7G-B11-022',
  'storage.objects RLS policies enforce per-user folder isolation (storage.foldername(name))[1] = auth.uid()::text for all 4 CRUD ops',
  () => {
    for (const op of ['for select', 'for insert', 'for update', 'for delete']) {
      assert.ok(storageMigrationSql.includes(op), `Missing storage.objects RLS policy ${op}`);
    }
    const folderChecks = storageMigrationSql.match(/\(storage\.foldername\(name\)\)\[1\]\s*=\s*auth\.uid\(\)::text/g) || [];
    assert.ok(folderChecks.length >= 5, `Expected >=5 per-user folder checks, found ${folderChecks.length}`);
  }
);

await runTest(
  'BA-7G-B11-023',
  'mutationApi.parseMutationResponse rejects null, non-completed status, missing ATOM records, and missing protocol/metrics',
  () => {
    assert.throws(() => mutationApi.parseMutationResponse(null), (e) => e.kind === 'server');
    assert.throws(
      () => mutationApi.parseMutationResponse({ ...makeMutationResponse(), status: 'failed' }),
      (e) => e.kind === 'server'
    );
    assert.throws(
      () => mutationApi.parseMutationResponse({ ...makeMutationResponse(), wild_type_pdb: 'HEADER ONLY' }),
      (e) => e.kind === 'server'
    );
    assert.throws(
      () => mutationApi.parseMutationResponse({ ...makeMutationResponse(), protocol: null }),
      (e) => e.kind === 'server'
    );
    const valid = mutationApi.parseMutationResponse(makeMutationResponse());
    assert.equal(valid.status, 'completed');
  }
);

await runTest(
  'BA-7G-B11-024',
  'requestStructuralMutation immediately rejects pre-aborted AbortSignal with cancelled error without invoking fetch',
  async () => {
    const ac = new AbortController();
    ac.abort();
    let fetchCalled = false;
    await assert.rejects(
      () =>
        mutationApi.requestStructuralMutation(
          {
            pdb_text: SAMPLE_WT_PDB,
            chain_id: 'A',
            residue_number: 10,
            insertion_code: '',
            expected_wild_type: 'ALA',
            target_amino_acid: 'VAL',
          },
          {
            baseUrl: 'https://api.example.org',
            tokenProvider: async () => 'tok-1',
            signal: ac.signal,
            fetchImpl: async () => {
              fetchCalled = true;
              return { ok: true, status: 200, json: async () => ({}) };
            },
          }
        ),
      (e) => e.kind === 'cancelled'
    );
    assert.equal(fetchCalled, false, 'Pre-aborted request must never hit fetch');
  }
);

await runTest(
  'BA-7G-B11-025',
  'dockingApi.detectLigandFormat allowlists only sdf/mol/mol2/pdb/pdbqt and rejects executable or web extensions',
  () => {
    assert.equal(dockingApi.detectLigandFormat('ligand.SDF'), 'sdf');
    assert.equal(dockingApi.detectLigandFormat('drug.mol'), 'mol');
    assert.equal(dockingApi.detectLigandFormat('drug.MOL2'), 'mol2');
    assert.equal(dockingApi.detectLigandFormat('pose.pdb'), 'pdb');
    assert.equal(dockingApi.detectLigandFormat('pose.pdbqt'), 'pdbqt');

    for (const bad of ['payload.js', 'evil.html', 'run.exe', 'noext', '']) {
      assert.throws(() => dockingApi.detectLigandFormat(bad), /Unsupported ligand file extension/);
    }
  }
);

console.log(`\nBatch 11 Offline Validation Summary: ${passed}/${passed + failed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
