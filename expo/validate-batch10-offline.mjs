/**
 * Batch 10 Offline Validation Suite (25 valid unique in-quota cases: BA-7G-B10-001..025)
 *
 * Categories covered (strictly within remaining 7 open quotas, 0 overflow):
 *   - Forms (3):               BA-7G-B10-001 .. BA-7G-B10-003  (47 -> 50/50 FULL)
 *   - UI Validation (4):       BA-7G-B10-004 .. BA-7G-B10-007  (46 -> 50/50 FULL)
 *   - Navigation (5):          BA-7G-B10-008 .. BA-7G-B10-012  (25 -> 30/30 FULL)
 *   - Session Management (3):  BA-7G-B10-013 .. BA-7G-B10-015  (13 -> 16/20)
 *   - CRUD Operations (4):     BA-7G-B10-016 .. BA-7G-B10-019  (35 -> 39/50)
 *   - Authentication (3):      BA-7G-B10-020 .. BA-7G-B10-022  (24 -> 27/40)
 *   - Authorization (3):       BA-7G-B10-023 .. BA-7G-B10-025  (17 -> 20/40)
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
const authStorageWeb = loadTsModule('src/lib/authStorage.ts');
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
const mutationPersistence = loadTsModule('src/services/mutationPersistence.ts', {
  '../lib/supabase': { supabase: {} },
});

const appSource = fs.readFileSync(path.join(__dirname, 'App.tsx'), 'utf8');
const authScreenSource = fs.readFileSync(path.join(__dirname, 'src/auth/AuthScreen.tsx'), 'utf8');
const authGateSource = fs.readFileSync(path.join(__dirname, 'src/auth/AuthGate.tsx'), 'utf8');
const signOutSource = fs.readFileSync(path.join(__dirname, 'src/auth/SignOutButton.tsx'), 'utf8');
const authStorageNativeSource = fs.readFileSync(path.join(__dirname, 'src/lib/authStorage.native.ts'), 'utf8');

const SAMPLE_WT_PDB =
  'ATOM      1  N   ALA A  10      11.104  13.207  10.000  1.00 20.00           N\n' +
  'ATOM      2  CA  ALA A  10      12.560  13.300  10.000  1.00 20.00           C\nEND\n';
const SAMPLE_MUT_PDB =
  'ATOM      1  N   VAL A  10      11.104  13.207  10.000  1.00 20.00           N\n' +
  'ATOM      2  CA  VAL A  10      12.580  13.310  10.020  1.00 20.00           C\nEND\n';

function makeMutationResponse(overrides = {}) {
  return {
    status: 'completed',
    mutation_id: '11111111-2222-4333-8444-555555555555',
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
    animation_frames: [
      { index: 0, label: 'WT', stage: 'wild_type', residue_name: 'ALA', iteration: 0, local_clashes: 0, description: 'WT', pdb_text: SAMPLE_WT_PDB },
      { index: 1, label: 'Mut', stage: 'mutant_final', residue_name: 'VAL', iteration: 100, local_clashes: 0, description: 'Mut', pdb_text: SAMPLE_MUT_PDB },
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
// FORMS (3 cases: BA-7G-B10-001 .. BA-7G-B10-003 -> 50/50 FULL)
// =========================================================================

await runTest(
  'BA-7G-B10-001',
  'validateMutationRequestPayload rejects empty PDB, missing chain, non-integer residue, bad AA codes, and no-op self-mutation',
  () => {
    const valid = {
      pdb_text: SAMPLE_WT_PDB,
      chain_id: 'A',
      residue_number: 10,
      insertion_code: '',
      expected_wild_type: 'ALA',
      target_amino_acid: 'VAL',
    };
    assert.doesNotThrow(() => mutationApi.validateMutationRequestPayload(valid));

    assert.throws(
      () => mutationApi.validateMutationRequestPayload({ ...valid, pdb_text: '   ' }),
      (e) => e.kind === 'validation' && /Upload a valid PDB/i.test(e.message)
    );
    assert.throws(
      () => mutationApi.validateMutationRequestPayload({ ...valid, chain_id: '' }),
      (e) => e.kind === 'validation' && /valid protein chain/i.test(e.message)
    );
    assert.throws(
      () => mutationApi.validateMutationRequestPayload({ ...valid, residue_number: 10.5 }),
      (e) => e.kind === 'validation' && /valid residue number/i.test(e.message)
    );
    assert.throws(
      () => mutationApi.validateMutationRequestPayload({ ...valid, target_amino_acid: 'V' }),
      (e) => e.kind === 'validation' && /3-letter codes/i.test(e.message)
    );
    assert.throws(
      () => mutationApi.validateMutationRequestPayload({ ...valid, target_amino_acid: 'ala' }),
      (e) => e.kind === 'validation' && /must differ from the wild-type/i.test(e.message)
    );
  }
);

await runTest(
  'BA-7G-B10-002',
  'getMutationApiBaseUrl strips trailing slashes, accepts http/https, and rejects empty or non-HTTP(S) schemes',
  () => {
    assert.equal(mutationApi.getMutationApiBaseUrl('https://api.bioanalyzer.org///'), 'https://api.bioanalyzer.org');
    assert.equal(mutationApi.getMutationApiBaseUrl('  http://127.0.0.1:8000/ '), 'http://127.0.0.1:8000');

    assert.throws(
      () => mutationApi.getMutationApiBaseUrl('   '),
      (e) => e.kind === 'config' && /EXPO_PUBLIC_API_URL is not configured/i.test(e.message)
    );
    assert.throws(
      () => mutationApi.getMutationApiBaseUrl('ftp://example.com'),
      (e) => e.kind === 'config' && /Expected an http:\/\/ or https:\/\//i.test(e.message)
    );
    assert.throws(
      () => mutationApi.getMutationApiBaseUrl('javascript:alert(1)'),
      (e) => e.kind === 'config'
    );
  }
);

await runTest(
  'BA-7G-B10-003',
  'AuthScreen enforces confirm-password match and MIN_PASSWORD on Sign Up while gating confirm field to signup mode only',
  () => {
    assert.ok(authScreenSource.includes('MIN_PASSWORD'));
    assert.ok(authScreenSource.includes('password !== confirm'));
    assert.ok(authScreenSource.includes('{isSignup && ('));
    assert.ok(authScreenSource.includes('testID="auth-confirm-password"'));
  }
);

// =========================================================================
// UI VALIDATION (4 cases: BA-7G-B10-004 .. BA-7G-B10-007 -> 50/50 FULL)
// =========================================================================

await runTest(
  'BA-7G-B10-004',
  'toFriendlyAuthError sets needsConfirmation for unconfirmed emails and suggestLogin for duplicate accounts',
  () => {
    const unconfirmed = authErrors.toFriendlyAuthError({ code: 'email_not_confirmed', message: 'Email not confirmed' });
    assert.equal(unconfirmed.needsConfirmation, true);
    assert.match(unconfirmed.message, /not been confirmed/i);

    const dup1 = authErrors.toFriendlyAuthError({ code: 'user_already_exists', message: 'User exists' });
    assert.equal(dup1.suggestLogin, true);
    assert.match(dup1.message, /already exists/i);

    const dup2 = authErrors.toFriendlyAuthError({ code: 'email_exists', message: 'exists' });
    assert.equal(dup2.suggestLogin, true);
  }
);

await runTest(
  'BA-7G-B10-005',
  'toFriendlyAuthError formats weak_password reasons (length, characters, pwned) and handles empty reasons cleanly',
  () => {
    const detailed = authErrors.toFriendlyAuthError({
      code: 'weak_password',
      reasons: ['length', 'characters', 'pwned'],
      message: 'weak',
    });
    assert.match(detailed.message, /make it longer/);
    assert.match(detailed.message, /mix of letters, numbers and symbols/);
    assert.match(detailed.message, /data breach/);

    const minimal = authErrors.toFriendlyAuthError({ name: 'AuthWeakPasswordError', reasons: [] });
    assert.equal(minimal.message, 'Password is too weak.');
  }
);

await runTest(
  'BA-7G-B10-006',
  'HomeScreen header displays active advanced tool label/icon on nav-advanced-button and toggles chevron indicator',
  () => {
    assert.ok(appSource.includes("activeAdvanced ? activeAdvanced.label : 'Advanced'"));
    assert.ok(appSource.includes("dropdownOpen ? 'chevronUp' : 'chevronDown'"));
    assert.ok(appSource.includes('testID="nav-advanced-button"'));
    assert.ok(appSource.includes('testID="nav-advanced-menu"'));
  }
);

await runTest(
  'BA-7G-B10-007',
  'BASE_COLOR maps all 5 DNA/RNA bases (A,T,U,G,C) to hex colors and CODON_TABLE defines all 64 codons including 3 Stop codons',
  () => {
    const baseMatch = appSource.match(/const BASE_COLOR: Record<string, string> = \{([^}]+)\};/);
    assert.ok(baseMatch, 'BASE_COLOR definition must exist');
    for (const b of ['A', 'T', 'U', 'G', 'C']) {
      assert.match(baseMatch[1], new RegExp(`\\b${b}:\\s*'#[0-9a-fA-F]{6}'`), `Missing hex color for base ${b}`);
    }

    const codonMatch = appSource.match(/const CODON_TABLE: Record<string, string> = \{([\s\S]*?)\n\};/);
    assert.ok(codonMatch, 'CODON_TABLE definition must exist');
    const entries = [...codonMatch[1].matchAll(/\b([ACGT]{3}):\s*'([A-Za-z]+)'/g)];
    assert.equal(entries.length, 64, `Expected 64 codons, found ${entries.length}`);
    const stops = entries.filter((m) => m[2] === 'Stop').map((m) => m[1]).sort();
    assert.deepEqual(stops, ['TAA', 'TAG', 'TGA']);
  }
);

// =========================================================================
// NAVIGATION (5 cases: BA-7G-B10-008 .. BA-7G-B10-012 -> 30/30 FULL)
// =========================================================================

await runTest(
  'BA-7G-B10-008',
  'TABS (11 primary) and ADVANCED_TABS (4 dropdown) form a disjoint 15-tool partition with unique keys and testIDs',
  () => {
    const tabsBlock = appSource.match(/const TABS = \[([\s\S]*?)\];/);
    const advBlock = appSource.match(/const ADVANCED_TABS = \[([\s\S]*?)\];/);
    assert.ok(tabsBlock && advBlock);

    const parseItems = (block) =>
      [...block.matchAll(/key:\s*'([^']+)'[\s\S]*?testID:\s*'([^']+)'/g)].map((m) => ({ key: m[1], testID: m[2] }));
    const primary = parseItems(tabsBlock[1]);
    const advanced = parseItems(advBlock[1]);

    assert.equal(primary.length, 11);
    assert.equal(advanced.length, 4);
    const allKeys = [...primary, ...advanced].map((i) => i.key);
    const allIds = [...primary, ...advanced].map((i) => i.testID);
    assert.equal(new Set(allKeys).size, 15, 'All 15 tool keys must be unique and disjoint');
    assert.equal(new Set(allIds).size, 15, 'All 15 navigation testIDs must be unique');
  }
);

await runTest(
  'BA-7G-B10-009',
  'HomeScreen defaults initial tab state to dashboard and passes valid ToolKey contextTab to BioAnalyzerContextProvider',
  () => {
    assert.ok(appSource.includes("const [tab, setTab] = useState<ToolKey | 'dashboard'>('dashboard');"));
    assert.ok(appSource.includes("const contextTab: ToolKey = tab === 'dashboard' ? 'gc' : tab;"));
    assert.ok(appSource.includes('<BioAnalyzerContextProvider activeTab={contextTab}>'));
  }
);

await runTest(
  'BA-7G-B10-010',
  'App root wraps HomeScreen inside AuthProvider and AuthGate so unauthenticated sessions cannot reach tool navigation',
  () => {
    assert.match(
      appSource,
      /export default function App\(\)[\s\S]*?<AuthProvider>[\s\S]*?<AuthGate>[\s\S]*?<HomeScreen \/>[\s\S]*?<\/AuthGate>[\s\S]*?<\/AuthProvider>/
    );
  }
);

await runTest(
  'BA-7G-B10-011',
  'AuthScreen mode switcher navigates bidirectionally between login and signup and resets stale banner state',
  () => {
    assert.ok(authScreenSource.includes('testID={`auth-mode-${m}`}'));
    assert.ok(authScreenSource.includes('testID="auth-switch-mode"'));
    assert.ok(authScreenSource.includes('setBanner(null)'));
  }
);

await runTest(
  'BA-7G-B10-012',
  'Primary nav exposes nav-mutant-viewer and nav-ligand-docking while Advanced dropdown exposes all 4 specialized tools',
  () => {
    for (const id of [
      'nav-mutant-viewer',
      'nav-ligand-docking',
      'nav-fasta-parser',
      'nav-pdb-viewer',
      'nav-motif-finder',
      'nav-phylogenetic-tree',
    ]) {
      assert.ok(appSource.includes(`testID: '${id}'`), `Missing nav testID ${id}`);
    }
  }
);

// =========================================================================
// SESSION MANAGEMENT (3 cases: BA-7G-B10-013 .. BA-7G-B10-015 -> 16/20)
// =========================================================================

await runTest(
  'BA-7G-B10-013',
  'Web authStorage safely no-ops when window is absent and delegates getItem/setItem/removeItem to localStorage when present',
  async () => {
    const prevWindow = globalThis.window;
    try {
      delete globalThis.window;
      assert.equal(await authStorageWeb.authStorage.getItem('sb-test'), null);
      await authStorageWeb.authStorage.setItem('sb-test', 'val');
      await authStorageWeb.authStorage.removeItem('sb-test');

      const backing = new Map();
      globalThis.window = {
        localStorage: {
          getItem: (k) => (backing.has(k) ? backing.get(k) : null),
          setItem: (k, v) => backing.set(k, v),
          removeItem: (k) => backing.delete(k),
        },
      };
      await authStorageWeb.authStorage.setItem('sb-session', '{"access":"tok"}');
      assert.equal(await authStorageWeb.authStorage.getItem('sb-session'), '{"access":"tok"}');
      await authStorageWeb.authStorage.removeItem('sb-session');
      assert.equal(await authStorageWeb.authStorage.getItem('sb-session'), null);
    } finally {
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
    }
  }
);

await runTest(
  'BA-7G-B10-014',
  'Native authStorage.native.ts delegates session storage to expo-sqlite/kv-store AsyncStorage-compatible module',
  () => {
    assert.ok(authStorageNativeSource.includes("import Storage from 'expo-sqlite/kv-store';"));
    assert.ok(authStorageNativeSource.includes('export const authStorage = Storage;'));
  }
);

await runTest(
  'BA-7G-B10-015',
  'requestStructuralMutation silently calls refreshSession when getSession is empty and throws 401 auth error if refresh fails',
  async () => {
    let refreshCalls = 0;
    const modWithRefresh = loadTsModule('src/services/mutationApi.ts', {
      '../lib/supabase': {
        supabase: {
          auth: {
            getSession: async () => ({ data: { session: null }, error: null }),
            refreshSession: async () => {
              refreshCalls += 1;
              return { data: { session: { access_token: 'refreshed-jwt' } }, error: null };
            },
          },
        },
      },
    });

    let seenAuth = '';
    const validPayload = {
      pdb_text: SAMPLE_WT_PDB,
      chain_id: 'A',
      residue_number: 10,
      insertion_code: '',
      expected_wild_type: 'ALA',
      target_amino_acid: 'VAL',
    };
    const resp = await modWithRefresh.requestStructuralMutation(validPayload, {
      baseUrl: 'https://api.example.org',
      fetchImpl: async (_url, init) => {
        seenAuth = init.headers.Authorization;
        return { ok: true, status: 200, json: async () => makeMutationResponse() };
      },
    });
    assert.equal(refreshCalls, 1);
    assert.equal(seenAuth, 'Bearer refreshed-jwt');
    assert.equal(resp.status, 'completed');

    // Now test both getSession and refreshSession failing -> MutationApiError(kind='auth', status=401)
    await assert.rejects(
      () =>
        mutationApi.requestStructuralMutation(validPayload, {
          baseUrl: 'https://api.example.org',
          fetchImpl: async () => {
            throw new Error('fetch should not be called without token');
          },
        }),
      (e) => e.kind === 'auth' && e.status === 401
    );
  }
);

// =========================================================================
// CRUD OPERATIONS (4 cases: BA-7G-B10-016 .. BA-7G-B10-019 -> 39/50)
// =========================================================================

await runTest(
  'BA-7G-B10-016',
  'saveCompletedMutationToSupabase uploads WT, Mutant, and frames to user-scoped paths and rolls back Storage on DB insert failure',
  async () => {
    const uploaded = [];
    const removed = [];
    const mockClient = {
      storage: {
        from: () => ({
          upload: async (p) => {
            uploaded.push(p);
            return { error: null };
          },
          remove: async (paths) => {
            removed.push(...paths);
            return { error: null };
          },
        }),
      },
      from: () => ({
        insert: () => ({
          select: () => ({
            single: async () => ({ data: null, error: { message: 'DB failure' } }),
          }),
        }),
      }),
    };

    await assert.rejects(
      () =>
        mutationPersistence.saveCompletedMutationToSupabase(
          'user-42',
          '1CRN_clean.pdb',
          makeMutationResponse(),
          { client: mockClient, simulateDbInsertFailure: true }
        ),
      /Simulated database insert failure/
    );
    assert.equal(uploaded.length, 3);
    assert.ok(uploaded.every((p) => p.startsWith('user-42/11111111-2222-4333-8444-555555555555/')));
    assert.deepEqual(removed, uploaded, 'All uploaded storage objects must be rolled back on DB insert failure');
  }
);

await runTest(
  'BA-7G-B10-017',
  'saveUnsuccessfulMutationToSupabase persists failed and cancelled rows with zero frames, null metrics, and no storage uploads',
  async () => {
    let insertedRow = null;
    const mockClient = {
      from: () => ({
        insert: (row) => {
          insertedRow = row;
          return {
            select: () => ({
              single: async () => ({ data: { ...row, created_at: '2026-12-12T00:00:00Z', updated_at: '2026-12-12T00:00:00Z' }, error: null }),
            }),
          };
        },
      }),
    };

    const row = await mutationPersistence.saveUnsuccessfulMutationToSupabase(
      'user-99',
      '2GB1.pdb',
      { chain_id: 'ABC', residue_number: 15, insertion_code: 'XY', expected_wild_type: 'ala', target_amino_acid: 'trp' },
      'cancelled',
      'User cancelled request',
      'cancelled',
      [],
      mockClient
    );
    assert.equal(row.status, 'cancelled');
    assert.equal(insertedRow.structure_identifier, '2GB1');
    assert.equal(insertedRow.chain_id, 'AB', 'chain_id must truncate to max 2 chars');
    assert.equal(insertedRow.insertion_code, 'X', 'insertion_code must truncate to max 1 char');
    assert.equal(insertedRow.wild_type_residue, 'ALA');
    assert.equal(insertedRow.target_amino_acid, 'TRP');
    assert.equal(insertedRow.frame_count, 0);
    assert.equal(insertedRow.metrics, null);
    assert.equal(insertedRow.wt_pdb_path, null);
  }
);

await runTest(
  'BA-7G-B10-018',
  'fetchMutationHistoryPage queries newest-first with exact pagination range and computes hasMore across pages',
  async () => {
    let seenRange = null;
    let seenOrder = null;
    const makeClient = (rows, count) => ({
      from: () => ({
        select: () => ({
          order: (col, opts) => {
            seenOrder = { col, opts };
            return {
              range: async (from, to) => {
                seenRange = [from, to];
                return { data: rows, error: null, count };
              },
            };
          },
        }),
      }),
    });

    const page0 = await mutationPersistence.fetchMutationHistoryPage(0, 2, makeClient([{ id: 'r1' }, { id: 'r2' }], 5));
    assert.deepEqual(seenOrder, { col: 'created_at', opts: { ascending: false } });
    assert.deepEqual(seenRange, [0, 1]);
    assert.equal(page0.totalCount, 5);
    assert.equal(page0.hasMore, true);

    const page2 = await mutationPersistence.fetchMutationHistoryPage(2, 2, makeClient([{ id: 'r5' }], 5));
    assert.deepEqual(seenRange, [4, 5]);
    assert.equal(page2.hasMore, false);
  }
);

await runTest(
  'BA-7G-B10-019',
  'loadSavedMutationResult rejects non-completed rows, hydrates PDBs with malformed-frame fallback, and deleteSavedMutationRecord cleans Storage',
  async () => {
    await assert.rejects(
      () => mutationPersistence.loadSavedMutationResult({ status: 'failed' }),
      /Only completed mutation runs/
    );

    const removedPaths = [];
    let deletedId = null;
    const mockRow = {
      id: 'row-1',
      user_id: 'u1',
      status: 'completed',
      chain_id: 'A',
      residue_number: 10,
      insertion_code: '',
      wild_type_residue: 'ALA',
      target_amino_acid: 'VAL',
      runtime_seconds: 1.5,
      storage_bucket: 'mutation-structures',
      wt_pdb_path: 'u1/row-1/wild_type.pdb',
      mutant_pdb_path: 'u1/row-1/mutant.pdb',
      animation_frames_path: 'u1/row-1/animation_frames.json',
      metrics: {
        local_shell_residue_count: 10,
        neighbor_counts: { radius_angstrom: 5, wild_type: 4, mutant: 5 },
        local_backbone_rmsd_angstrom: 0.1,
        local_heavy_atom_rmsd_angstrom: 0.3,
        distant_backbone: { wild_type_rmsd_angstrom: 0, wild_type_max_disp_angstrom: 0, mutant_rmsd_angstrom: 0, mutant_max_disp_angstrom: 0 },
        clashes: { cutoff_angstrom: 2.2, wild_type_before: 0, wild_type_after: 0, mutant_before: 1, mutant_after: 0 },
        missing_atoms_and_residues: { wild_type_missing_residues: 0, wild_type_missing_atoms: 0, mutant_missing_residues: 0, mutant_missing_atoms: 0 },
        expected_sidechain_present: true,
        mutant_residue_heavy_atoms: ['CB'],
        requested_mutation: 'A:ALA10VAL',
        disclaimer: 'Local minimization only.',
      },
      protocol: makeMutationResponse().protocol,
      timeline_events: [],
    };

    const mockClient = {
      storage: {
        from: () => ({
          download: async (p) => {
            if (p.endsWith('wild_type.pdb')) return { data: { text: async () => SAMPLE_WT_PDB }, error: null };
            if (p.endsWith('mutant.pdb')) return { data: { text: async () => SAMPLE_MUT_PDB }, error: null };
            return { data: { text: async () => '{malformed json' }, error: null };
          },
          remove: async (paths) => {
            removedPaths.push(...paths);
            return { error: null };
          },
        }),
      },
      from: () => ({
        delete: () => ({
          eq: async (_col, id) => {
            deletedId = id;
            return { error: null };
          },
        }),
      }),
    };

    const loaded = await mutationPersistence.loadSavedMutationResult(mockRow, mockClient);
    assert.equal(loaded.wild_type_pdb, SAMPLE_WT_PDB);
    assert.equal(loaded.mutant_pdb, SAMPLE_MUT_PDB);
    assert.deepEqual(loaded.animation_frames, [], 'Malformed frames JSON must fall back gracefully to empty array');

    await mutationPersistence.deleteSavedMutationRecord(mockRow, mockClient);
    assert.equal(deletedId, 'row-1');
    assert.deepEqual(removedPaths, [
      'u1/row-1/wild_type.pdb',
      'u1/row-1/mutant.pdb',
      'u1/row-1/animation_frames.json',
    ]);
  }
);

// =========================================================================
// AUTHENTICATION (3 cases: BA-7G-B10-020 .. BA-7G-B10-022 -> 27/40)
// =========================================================================

await runTest(
  'BA-7G-B10-020',
  'toFriendlyAuthError maps invalid_credentials, validation_failed, signup_disabled, rate limits (429), and network errors',
  () => {
    assert.equal(
      authErrors.toFriendlyAuthError({ code: 'invalid_credentials' }).message,
      'Incorrect email or password.'
    );
    assert.equal(
      authErrors.toFriendlyAuthError({ code: 'email_address_invalid' }).message,
      'Please enter a valid email address.'
    );
    assert.equal(
      authErrors.toFriendlyAuthError({ code: 'signup_disabled' }).message,
      'New sign-ups are currently disabled for BioAnalyzer.'
    );
    assert.match(authErrors.toFriendlyAuthError({ code: 'over_email_send_rate_limit' }).message, /Too many emails sent/);
    assert.match(authErrors.toFriendlyAuthError({ status: 429 }).message, /Too many attempts/);
    assert.match(authErrors.toFriendlyAuthError({ name: 'AuthRetryableFetchError' }).message, /Network error/);
  }
);

await runTest(
  'BA-7G-B10-021',
  'AuthGate renders AuthLoadingScreen while initializing, AuthScreen when unauthenticated, and children only with a session',
  () => {
    assert.ok(authGateSource.includes('if (initializing) return <AuthLoadingScreen />;'));
    assert.ok(authGateSource.includes('if (!session) return <AuthScreen />;'));
    assert.ok(authGateSource.includes('return <>{children}</>;'));
  }
);

await runTest(
  'BA-7G-B10-022',
  'SignOutButton gates sign-out behind confirmation, disables button while busy, and surfaces sign-out errors',
  () => {
    assert.ok(signOutSource.includes('testID="header-signout"'));
    assert.ok(signOutSource.includes('accessibilityRole="button"'));
    assert.ok(signOutSource.includes('disabled={busy}'));
    assert.ok(signOutSource.includes('window.confirm'));
    assert.ok(signOutSource.includes('Sign out failed'));
  }
);

// =========================================================================
// AUTHORIZATION (3 cases: BA-7G-B10-023 .. BA-7G-B10-025 -> 20/40)
// =========================================================================

await runTest(
  'BA-7G-B10-023',
  'dockingApi attaches Bearer Authorization header on requests and maps HTTP 401 to DockingApiError(isAuth=true)',
  async () => {
    const seenHeaders = [];
    const okFetch = async (_url, init) => {
      seenHeaders.push(init.headers.Authorization);
      return { ok: true, status: 200, json: async () => ({ job_id: 'j1', status: 'queued' }) };
    };
    await dockingApi.getDockingJob('job-123', {
      baseUrl: 'https://api.example.org',
      tokenProvider: async () => 'jwt-abc-123',
      fetchImpl: okFetch,
    });
    await dockingApi.cancelDockingJob('job-123', {
      baseUrl: 'https://api.example.org',
      tokenProvider: async () => 'jwt-abc-123',
      fetchImpl: okFetch,
    });
    assert.deepEqual(seenHeaders, ['Bearer jwt-abc-123', 'Bearer jwt-abc-123']);

    await assert.rejects(
      () =>
        dockingApi.getDockingJob('job-123', {
          baseUrl: 'https://api.example.org',
          tokenProvider: async () => 'expired-jwt',
          fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ detail: 'Unauthorized' }) }),
        }),
      (e) => e.isAuth === true && e.status === 401
    );
  }
);

await runTest(
  'BA-7G-B10-024',
  'mutationApi.mapHttpError classifies 401 as auth, 400/413/422 as validation, 429/503 as unavailable, and 500 as server',
  () => {
    assert.equal(mutationApi.mapHttpError(401).kind, 'auth');
    assert.equal(mutationApi.mapHttpError(400, 'Bad PDB').kind, 'validation');
    assert.equal(mutationApi.mapHttpError(422, 'Unprocessable').kind, 'validation');
    assert.equal(mutationApi.mapHttpError(413).kind, 'validation');
    assert.equal(mutationApi.mapHttpError(429).kind, 'unavailable');
    assert.equal(mutationApi.mapHttpError(503).kind, 'unavailable');
    assert.equal(mutationApi.mapHttpError(500, 'Crash').kind, 'server');
  }
);

await runTest(
  'BA-7G-B10-025',
  'mutationPersistence namespaces Storage paths by userId/mutationId and extracts 4-char PDB IDs safely',
  () => {
    assert.equal(
      mutationPersistence.buildStoragePath('uid-123', 'mut-456', 'wild_type.pdb'),
      'uid-123/mut-456/wild_type.pdb'
    );
    assert.equal(mutationPersistence.extractStructureIdentifier('1crn.pdb'), '1CRN');
    assert.equal(mutationPersistence.extractStructureIdentifier('6LU7_chainA.pdb'), '6LU7');
    assert.equal(mutationPersistence.extractStructureIdentifier('custom_protein.pdb'), null);
    assert.equal(mutationPersistence.extractStructureIdentifier('../../etc/passwd'), null);
  }
);

console.log(`\nBatch 10 Offline Validation Summary: ${passed}/${passed + failed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
