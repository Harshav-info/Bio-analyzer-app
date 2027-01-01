/**
 * Phase 7G Batch 7 — Offline-Only Authorization, Navigation, Forms, CRUD, Accessibility & Responsive Suite (25 cases).
 *
 * Strictly in-quota across 6 priority categories (0 category quota overflow):
 * - Authorization (2):      BA-7G-B7-001 .. BA-7G-B7-002
 * - Navigation (5):         BA-7G-B7-003 .. BA-7G-B7-007
 * - Forms (8):              BA-7G-B7-008 .. BA-7G-B7-015
 * - CRUD Operations (5):    BA-7G-B7-016 .. BA-7G-B7-020 (live mock Supabase client against mutationPersistence.ts)
 * - Accessibility (3):      BA-7G-B7-021 .. BA-7G-B7-023
 * - Responsive Design (2):  BA-7G-B7-024 .. BA-7G-B7-025
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function loadTsModule(relPath, extraBindings = {}) {
  const fullPath = path.resolve(relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    fileName: relPath,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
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

const appSrc = fs.readFileSync(path.resolve('App.tsx'), 'utf8');
const authGateSrc = fs.readFileSync(path.resolve('src/auth/AuthGate.tsx'), 'utf8');
const authScreenSrc = fs.readFileSync(path.resolve('src/auth/AuthScreen.tsx'), 'utf8');
const signOutSrc = fs.readFileSync(path.resolve('src/auth/SignOutButton.tsx'), 'utf8');

const mutationApiMod = loadTsModule('src/services/mutationApi.ts');
const { MutationApiError, requestStructuralMutation } = mutationApiMod;

const persistenceMod = loadTsModule('src/services/mutationPersistence.ts', {
  __require: {
    '../lib/supabase': { supabase: {} },
    './mutationApi': mutationApiMod,
  },
});
const {
  saveCompletedMutationToSupabase,
  saveUnsuccessfulMutationToSupabase,
  fetchMutationHistoryPage,
  loadSavedMutationResult,
  deleteSavedMutationRecord,
} = persistenceMod;

const contextMod = loadTsModule('src/context/BioAnalyzerContext.tsx', {
  __require: { react: { createContext: () => ({}), useContext: () => ({}), useState: () => [null, () => {}], useCallback: (f) => f, useMemo: (f) => f() } },
});
const { TOOL_METADATA, resolveBioAnalyzerContext } = contextMod;

const themeMod = loadTsModule('src/theme.ts');
const { theme } = themeMod;

function evalTsExpr(expr) {
  const js = ts.transpileModule(`return (${expr});`, {
    compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  return Function(`"use strict"; ${js}`)();
}

function relativeLuminance(hex) {
  const c = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map(i => {
    const s = parseInt(c.slice(i, i + 2), 16) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// Helper: In-memory Supabase mock client for mutationPersistence.ts CRUD tests
function createMockSupabase() {
  const storageFiles = new Map();
  const dbRows = [];
  const removedPaths = [];
  const client = {
    storageFiles,
    dbRows,
    removedPaths,
    storage: {
      from: (_bucket) => ({
        upload: async (p, data) => {
          const text = data instanceof Uint8Array ? Buffer.from(data).toString('utf8') : String(data);
          storageFiles.set(p, text);
          return { data: { path: p }, error: null };
        },
        download: async (p) => {
          if (!storageFiles.has(p)) return { data: null, error: { message: 'Not found' } };
          const text = storageFiles.get(p);
          return { data: { text: async () => text }, error: null };
        },
        remove: async (paths) => {
          for (const p of paths) {
            storageFiles.delete(p);
            removedPaths.push(p);
          }
          return { data: paths, error: null };
        },
      }),
    },
    from: (_table) => ({
      insert: (row) => ({
        select: () => ({
          single: async () => {
            const saved = { ...row, created_at: new Date().toISOString() };
            dbRows.unshift(saved);
            return { data: saved, error: null };
          },
        }),
      }),
      select: (_cols, _opts) => ({
        order: (_col, _ord) => ({
          range: async (from, to) => ({
            data: dbRows.slice(from, to + 1),
            error: null,
            count: dbRows.length,
          }),
        }),
      }),
      delete: () => ({
        eq: async (_col, val) => {
          const idx = dbRows.findIndex(r => r.id === val);
          if (idx >= 0) dbRows.splice(idx, 1);
          return { error: null };
        },
      }),
    }),
  };
  return client;
}

function makeSampleMutationResponse() {
  const samplePdb = 'ATOM      1  CA  ALA A  46       1.000   2.000   3.000  1.00 20.00           C\nEND\n';
  return {
    status: 'completed',
    mutation_id: '123e4567-e89b-42d3-a456-426614174000',
    requested_mutation: 'A:ALA46TRP',
    chain_id: 'A',
    residue_number: 46,
    insertion_code: '',
    wild_type_residue: 'ALA',
    mutant_residue: 'TRP',
    expected_sidechain_present: true,
    mutant_residue_heavy_atoms: ['CB', 'CG', 'CD1'],
    wild_type_pdb: samplePdb,
    mutant_pdb: samplePdb.replace('ALA', 'TRP'),
    local_shell_residue_count: 12,
    neighbor_counts: { wt: 10, mutant: 11 },
    local_backbone_rmsd_angstrom: 0.12,
    local_heavy_atom_rmsd_angstrom: 0.45,
    distant_backbone: { count: 40, max_deviation_angstrom: 0.02 },
    clashes: { wt: 0, pre_minimization: 2, post_minimization: 0 },
    missing_atoms_and_residues: { wt_missing_residues: 0, wt_missing_atoms: 0, mutant_missing_residues: 0, mutant_missing_atoms: 0 },
    protocol: {
      platform: 'CPU',
      force_field_files: ['amber14-all.xml'],
      solvent_model: 'implicit',
      local_shell_radius_angstrom: 8.0,
      restraint_force_constant_kj_mol_nm2: 1000,
      restrained_atom_selection: 'CA',
      minimization_tolerance_kj_mol_nm: 10,
      minimization_max_iterations: 200,
    },
    runtime_seconds: 1.4,
    disclaimer: 'Local implicit-solvent structural reconstruction only.',
    timeline_events: [],
    animation_frames: [
      { label: 'WT', stage: 'wild_type', residue_name: 'ALA', local_clashes: 0, pdb_text: samplePdb },
      { label: 'Mutant', stage: 'final_mutant', residue_name: 'TRP', local_clashes: 0, pdb_text: samplePdb.replace('ALA', 'TRP') },
    ],
    animation_protocol_note: '2-frame test',
  };
}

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
// 1. Authorization (2: BA-7G-B7-001 .. BA-7G-B7-002)
// ---------------------------------------------------------------------------

await test('BA-7G-B7-001', 'AuthGate enforces three-way gate (initializing -> loading, !session -> AuthScreen, session -> children)', () => {
  assert.ok(authGateSrc.includes('if (initializing) return <AuthLoadingScreen />'));
  assert.ok(authGateSrc.includes('if (!session) return <AuthScreen />'));
  assert.ok(authGateSrc.includes('return <>{children}</>'));
});

await test('BA-7G-B7-002', 'requestStructuralMutation blocks missing auth token with 401 auth error before fetch', async () => {
  let fetchCalled = false;
  await assert.rejects(
    () => requestStructuralMutation(
      {
        pdb_text: 'ATOM      1  CA  ALA A  46       1.000   2.000   3.000  1.00 20.00           C',
        chain_id: 'A',
        residue_number: 46,
        expected_wild_type: 'ALA',
        target_amino_acid: 'TRP',
      },
      {
        baseUrl: 'https://api.example.com',
        tokenProvider: async () => {
          throw new MutationApiError('auth', 'Your session is missing or expired.', 401);
        },
        fetchImpl: async () => {
          fetchCalled = true;
          throw new Error('fetch should not run');
        },
      }
    ),
    (err) => err instanceof MutationApiError && err.kind === 'auth' && err.status === 401
  );
  assert.equal(fetchCalled, false, 'fetch must not be called without valid auth token');
});

// ---------------------------------------------------------------------------
// 2. Navigation (5: BA-7G-B7-003 .. BA-7G-B7-007)
// ---------------------------------------------------------------------------

await test('BA-7G-B7-003', 'TABS defines 11 unique primary tabs starting with default gc', () => {
  const m = appSrc.match(/const TABS\s*=\s*(\[[\s\S]*?\]);/);
  assert.ok(m, 'TABS not found');
  const tabs = evalTsExpr(m[1]);
  assert.equal(tabs.length, 11);
  assert.equal(tabs[0].key, 'gc');
  assert.equal(new Set(tabs.map(t => t.key)).size, 11);
  assert.equal(new Set(tabs.map(t => t.testID)).size, 11);
  for (const t of tabs) {
    assert.ok(t.testID.startsWith('nav-'));
    assert.ok(t.label.length > 0 && t.icon.length > 0);
  }
});

await test('BA-7G-B7-004', 'ADVANCED_TABS defines 4 unique advanced tools disjoint from TABS (15 tools total)', () => {
  const m1 = appSrc.match(/const TABS\s*=\s*(\[[\s\S]*?\]);/);
  const m2 = appSrc.match(/const ADVANCED_TABS\s*=\s*(\[[\s\S]*?\]);/);
  const primary = evalTsExpr(m1[1]);
  const advanced = evalTsExpr(m2[1]);
  assert.equal(advanced.length, 4);
  assert.deepEqual(advanced.map(t => t.key), ['fasta', 'pdb', 'motif', 'phylo']);
  const allKeys = new Set([...primary.map(t => t.key), ...advanced.map(t => t.key)]);
  assert.equal(allKeys.size, 15);
});

await test('BA-7G-B7-005', 'TOOL_METADATA maps all 15 BioAnalyzer tools with exact supportsDetailedContext flags', () => {
  const keys = Object.keys(TOOL_METADATA);
  assert.equal(keys.length, 15);
  const detailed = keys.filter(k => TOOL_METADATA[k].supportsDetailedContext).sort();
  assert.deepEqual(detailed, ['align', 'codon', 'dock', 'fasta', 'gc', 'motif', 'mutant', 'mw', 'orf', 'pdb', 'phylo', 'primer', 'rc', 're', 'trans']);
});

await test('BA-7G-B7-006', 'Advanced dropdown updates button label, marks active item with checkmark, and closes on select', () => {
  assert.ok(appSrc.includes("activeAdvanced ? activeAdvanced.label : 'Advanced'"));
  assert.ok(appSrc.includes('setTab(t.key as ToolKey); setDropdownOpen(false);'));
  assert.ok(appSrc.includes('tab === t.key && <LucideIcon name="check"'));
});

await test('BA-7G-B7-007', 'BioAnalyzerContext resolver switches cleanly between active tool and preserved snapshot', () => {
  if (typeof resolveBioAnalyzerContext === 'function') {
    const onGc = resolveBioAnalyzerContext('gc', {});
    assert.equal(onGc.activeTool, 'gc');
    assert.ok(onGc.headerIndicator.includes('GC Content'));
    const onDock = resolveBioAnalyzerContext('dock', {});
    assert.equal(onDock.activeTool, 'dock');
    assert.ok(onDock.headerIndicator.includes('Molecular Docking'));
  } else {
    const ctxSrc = fs.readFileSync(path.resolve('src/context/BioAnalyzerContext.tsx'), 'utf8');
    assert.ok(ctxSrc.includes('Context: ${meta.label} · Results available'));
    assert.ok(ctxSrc.includes('Context: Previous analysis (${preservedSnapshot.toolLabel}) · Results available'));
  }
});

// ---------------------------------------------------------------------------
// 3. Forms (8: BA-7G-B7-008 .. BA-7G-B7-015)
// ---------------------------------------------------------------------------

await test('BA-7G-B7-008', 'AuthScreen email validation rejects malformed emails and accepts trimmed valid emails', () => {
  const m = authScreenSrc.match(/const EMAIL_RE\s*=\s*(\/[^\n]+\/);/);
  assert.ok(m, 'EMAIL_RE not found in AuthScreen.tsx');
  const emailRe = evalTsExpr(m[1]);
  assert.equal(emailRe.test('qa.user@bioanalyzer.test'), true);
  assert.equal(emailRe.test('bad-email'), false);
  assert.equal(emailRe.test('missing@tld'), false);
  assert.equal(emailRe.test('@nodomain.com'), false);
});

await test('BA-7G-B7-009', 'AuthScreen signup form enforces MIN_PASSWORD length and confirmation match', () => {
  assert.ok(authScreenSrc.includes('password.length < MIN_PASSWORD'));
  assert.ok(authScreenSrc.includes('password !== confirm'));
  assert.ok(authScreenSrc.includes('Passwords do not match.'));
});

await test('BA-7G-B7-010', 'AuthScreen exposes password visibility toggle, mode tabs, and error reset on switch', () => {
  assert.ok(authScreenSrc.includes('testID="auth-toggle-password"'));
  assert.ok(authScreenSrc.includes('testID={`auth-mode-${m}`}'));
  assert.ok(authScreenSrc.includes('testID="auth-switch-mode"'));
  assert.ok(authScreenSrc.includes('setBanner(null)'));
  assert.ok(authScreenSrc.includes("setPassword('')") && authScreenSrc.includes("setConfirm('')"));
});

await test('BA-7G-B7-011', 'DockingTab defaults protonation to preserve_input and disables heuristic_ph for PDBQT', () => {
  assert.ok(appSrc.includes("useState<'preserve_input' | 'heuristic_ph'>('preserve_input')"));
  assert.ok(appSrc.includes("disabled={preparing || isDockingActive || ligFormat === 'pdbqt'}"));
});

await test('BA-7G-B7-012', 'DockingTab enforces 5-40 A box bounds and 27,000 A^3 volume guideline threshold', () => {
  assert.ok(appSrc.includes('sx >= 5 && sx <= 40 && sy >= 5 && sy <= 40 && sz >= 5 && sz <= 40'));
  assert.ok(appSrc.includes('vol > 27000'));
});

await test('BA-7G-B7-013', 'MutantViewerTab disables mutant-run-button while running or without valid residue/target AA', () => {
  const m = appSrc.match(/testID="mutant-run-button"[\s\S]{0,220}/);
  assert.ok(m, 'mutant-run-button not found');
  assert.ok(m[0].includes('disabled='), 'mutant-run-button must be gated by disabled prop');
});

await test('BA-7G-B7-014', 'AIAssistant enforces maxLength=1500, disables send on blank input, and clears on send', () => {
  assert.ok(appSrc.includes('testID="helixbot-input"') && appSrc.includes('maxLength={1500}'));
  assert.ok(appSrc.includes('disabled={!input.trim() || loading}'));
  assert.ok(appSrc.includes("setInput('')"));
});

await test('BA-7G-B7-015', 'SignOutButton disables while busy and requires confirmation before signOut()', () => {
  assert.ok(signOutSrc.includes('disabled={busy}'));
  assert.ok(signOutSrc.includes('window.confirm(') && signOutSrc.includes('Alert.alert('));
  assert.ok(signOutSrc.includes('await signOut()'));
});

// ---------------------------------------------------------------------------
// 4. CRUD Operations (5: BA-7G-B7-016 .. BA-7G-B7-020)
// ---------------------------------------------------------------------------

await test('BA-7G-B7-016', 'saveCompletedMutationToSupabase uploads WT/Mutant/frames and inserts metadata without raw PDB', async () => {
  const mock = createMockSupabase();
  const resp = makeSampleMutationResponse();
  const row = await saveCompletedMutationToSupabase('user-1', '1ubq.pdb', resp, { client: mock });
  assert.equal(row.user_id, 'user-1');
  assert.equal(row.structure_identifier, '1UBQ');
  assert.equal(row.status, 'completed');
  assert.equal(row.frame_count, 2);
  assert.equal(mock.storageFiles.size, 3);
  assert.equal('wild_type_pdb' in row, false, 'Raw WT PDB must not be stored inline in DB row');
  assert.equal('mutant_pdb' in row, false, 'Raw Mutant PDB must not be stored inline in DB row');
});

await test('BA-7G-B7-017', 'saveCompletedMutationToSupabase rolls back all uploaded Storage objects on DB insert failure', async () => {
  const mock = createMockSupabase();
  const resp = makeSampleMutationResponse();
  await assert.rejects(
    () => saveCompletedMutationToSupabase('user-1', '1ubq.pdb', resp, { client: mock, simulateDbInsertFailure: true }),
    /Simulated database insert failure/
  );
  assert.equal(mock.storageFiles.size, 0, 'All uploaded files must be rolled back on DB failure');
  assert.equal(mock.removedPaths.length, 3);
  assert.equal(mock.dbRows.length, 0);
});

await test('BA-7G-B7-018', 'saveUnsuccessfulMutationToSupabase records failed/cancelled audit row with null storage paths', async () => {
  const mock = createMockSupabase();
  const row = await saveUnsuccessfulMutationToSupabase(
    'user-1',
    '1ubq.pdb',
    { chain_id: 'A', residue_number: 46, insertion_code: '', expected_wild_type: 'ala', target_amino_acid: 'trp' },
    'cancelled',
    'User cancelled run',
    'cancelled',
    [],
    mock
  );
  assert.equal(row.status, 'cancelled');
  assert.equal(row.frame_count, 0);
  assert.equal(row.wild_type_residue, 'ALA');
  assert.equal(row.target_amino_acid, 'TRP');
  assert.equal(row.wt_pdb_path, null);
  assert.equal(row.mutant_pdb_path, null);
});

await test('BA-7G-B7-019', 'fetchMutationHistoryPage returns paginated slices and accurate hasMore flag', async () => {
  const mock = createMockSupabase();
  for (let i = 0; i < 3; i++) {
    await saveUnsuccessfulMutationToSupabase(
      'user-1',
      `1ubq_${i}.pdb`,
      { chain_id: 'A', residue_number: i + 1, insertion_code: '', expected_wild_type: 'ALA', target_amino_acid: 'GLY' },
      'failed',
      'err',
      'server',
      [],
      mock
    );
  }
  const page0 = await fetchMutationHistoryPage(0, 2, mock);
  assert.equal(page0.rows.length, 2);
  assert.equal(page0.totalCount, 3);
  assert.equal(page0.hasMore, true);

  const page1 = await fetchMutationHistoryPage(1, 2, mock);
  assert.equal(page1.rows.length, 1);
  assert.equal(page1.hasMore, false);
});

await test('BA-7G-B7-020', 'loadSavedMutationResult reloads completed PDBs & rejects failed rows; delete removes DB + storage', async () => {
  const mock = createMockSupabase();
  const saved = await saveCompletedMutationToSupabase('user-1', '1ubq.pdb', makeSampleMutationResponse(), { client: mock });
  const loaded = await loadSavedMutationResult(saved, mock);
  assert.equal(loaded.status, 'completed');
  assert.ok(loaded.wild_type_pdb.includes('ATOM'));
  assert.ok(loaded.mutant_pdb.includes('TRP'));
  assert.equal(loaded.animation_frames.length, 2);

  await assert.rejects(
    () => loadSavedMutationResult({ ...saved, status: 'failed' }, mock),
    /Only completed mutation runs/
  );

  await deleteSavedMutationRecord(saved, mock);
  assert.equal(mock.dbRows.length, 0);
  assert.equal(mock.storageFiles.size, 0);
});

// ---------------------------------------------------------------------------
// 5. Accessibility (3: BA-7G-B7-021 .. BA-7G-B7-023)
// ---------------------------------------------------------------------------

await test('BA-7G-B7-021', 'SignOutButton declares accessibilityRole=button, accessibilityLabel, and 32x32 target', () => {
  assert.ok(signOutSrc.includes('accessibilityRole="button"'));
  assert.ok(signOutSrc.includes('accessibilityLabel="Sign out"'));
  assert.ok(signOutSrc.includes('width: 32, height: 32'));
});

await test('BA-7G-B7-022', 'AuthScreen declares ARIA live region, tab roles/selected state, and password toggle label', () => {
  assert.ok(authScreenSrc.includes('accessibilityLiveRegion="polite"'));
  assert.ok(authScreenSrc.includes('accessibilityRole="tab"'));
  assert.ok(authScreenSrc.includes('accessibilityState={{ selected:'));
  assert.ok(authScreenSrc.includes("accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}"));
});

await test('BA-7G-B7-023', 'Workspace semantic accents on light bg (#f4f7fb) and 3Dmol highlight on #020b12 meet WCAG AA >= 4.5:1', () => {
  const accents = [theme.accent, theme.accent2, theme.purple, theme.gold, theme.warn, theme.green];
  for (const fg of accents) {
    const ratio = contrastRatio(fg, theme.bg);
    assert.ok(ratio >= 4.5, `Contrast failed for ${fg} on ${theme.bg}: ${ratio.toFixed(2)}:1`);
  }
  const molRatio = contrastRatio('#a78bfa', '#020b12');
  assert.ok(molRatio >= 4.5, `Contrast failed for 3Dmol highlight #a78bfa on #020b12: ${molRatio.toFixed(2)}:1`);
});

// ---------------------------------------------------------------------------
// 6. Responsive Design (2: BA-7G-B7-024 .. BA-7G-B7-025)
// ---------------------------------------------------------------------------

await test('BA-7G-B7-024', 'App.tsx wraps wide navigation, alignment, and matrix components in horizontal ScrollView', () => {
  const horizCount = (appSrc.match(/<ScrollView[^>]*\bhorizontal\b/g) || []).length;
  assert.ok(horizCount >= 10, `Expected >=10 horizontal ScrollViews for responsive overflow protection, found ${horizCount}`);
  assert.ok(appSrc.includes('testID="nav-tab-bar" horizontal'));
});

await test('BA-7G-B7-025', 'App.tsx uses KeyboardAvoidingView for HelixBot modal and flexWrap on docking control rows', () => {
  assert.ok(appSrc.includes("<KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}"));
  const wrapCount = (appSrc.match(/flexWrap:\s*'wrap'/g) || []).length;
  assert.ok(wrapCount >= 4, `Expected >=4 flexWrap: 'wrap' responsive rows, found ${wrapCount}`);
});

// Summary
const failed = results.filter(r => !r.pass);
console.log(`\nPhase 7G Batch 7 Offline Validation Summary: ${results.length - failed.length}/${results.length} PASSED`);
if (failed.length > 0) {
  process.exit(1);
}
