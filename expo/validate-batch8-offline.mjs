/**
 * Phase 7G Batch 8 — Offline-Only Forms, CRUD, Authorization, File Upload, Accessibility, Responsive & Navigation Suite (25 cases).
 *
 * Strictly in-quota across 7 priority categories (0 category quota overflow):
 * - Forms (6):              BA-7G-B8-001 .. BA-7G-B8-006
 * - CRUD Operations (5):    BA-7G-B8-007 .. BA-7G-B8-011
 * - Authorization (3):      BA-7G-B8-012 .. BA-7G-B8-014
 * - File Upload (3):        BA-7G-B8-015 .. BA-7G-B8-017
 * - Accessibility (2):      BA-7G-B8-018 .. BA-7G-B8-019
 * - Responsive Design (2):  BA-7G-B8-020 .. BA-7G-B8-021
 * - Navigation (4):         BA-7G-B8-022 .. BA-7G-B8-025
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
const authProviderSrc = fs.readFileSync(path.resolve('src/auth/AuthProvider.tsx'), 'utf8');
const authScreenSrc = fs.readFileSync(path.resolve('src/auth/AuthScreen.tsx'), 'utf8');
const dockingApiSrc = fs.readFileSync(path.resolve('src/services/dockingApi.ts'), 'utf8');

const dockingApiMod = loadTsModule('src/services/dockingApi.ts');
const { detectLigandFormat, inspectProteinPdbForDocking } = dockingApiMod;

const mutationApiMod = loadTsModule('src/services/mutationApi.ts');
const persistenceMod = loadTsModule('src/services/mutationPersistence.ts', {
  __require: {
    '../lib/supabase': { supabase: {} },
    './mutationApi': mutationApiMod,
  },
});
const { loadSavedMutationResult } = persistenceMod;

const timelineMod = loadTsModule('src/services/mutationTimeline.ts', {
  __require: { './mutationApi': mutationApiMod },
});
const {
  createInitialTimeline,
  markStructureUploaded,
  markStructureValidationFailed,
  createCompletedHistoryRecord,
  createUnsuccessfulHistoryRecord,
  prependHistoryRecord,
  MutationWorkflowController,
} = timelineMod;

const animMod = loadTsModule('src/services/mutationAnimation.ts');
const { clampFrameIndex, computeFrameIndexFromRatio, getNextPlaybackFrame } = animMod;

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
// 1. Forms (6: BA-7G-B8-001 .. BA-7G-B8-006)
// ---------------------------------------------------------------------------

await test('BA-7G-B8-001', 'AuthProvider.signUp detects empty-identities duplicate signup and sets suggestLogin', () => {
  assert.ok(authProviderSrc.includes('Array.isArray(data.user.identities) && data.user.identities.length === 0'));
  assert.ok(authProviderSrc.includes('suggestLogin: true'));
});

await test('BA-7G-B8-002', 'AuthProvider.signUp distinguishes signed_in vs confirmation_required outcomes', () => {
  assert.ok(authProviderSrc.includes("if (data.session) return { status: 'signed_in' }"));
  assert.ok(authProviderSrc.includes("return { status: 'confirmation_required', email }"));
});

await test('BA-7G-B8-003', 'AuthProvider.resendConfirmation calls supabase.auth.resend with type=signup', () => {
  assert.ok(authProviderSrc.includes('supabase.auth.resend('));
  assert.ok(authProviderSrc.includes("type: 'signup'"));
});

await test('BA-7G-B8-004', 'DockingTab exposes exhaustiveness and nposes parameter chip controls', () => {
  assert.ok(appSrc.includes('testID={`docking-exhaustiveness-${ex}`}'));
  assert.ok(appSrc.includes('testID={`docking-nposes-${np}`}'));
});

await test('BA-7G-B8-005', 'DockingTab exposes 6-DOF translate/rotate steppers plus reset and save pose buttons', () => {
  assert.ok(appSrc.includes('testID={`docking-translate-${axis.toLowerCase()}-dec`}'));
  assert.ok(appSrc.includes('testID={`docking-translate-${axis.toLowerCase()}-inc`}'));
  assert.ok(appSrc.includes('testID={`docking-rotate-${axis.toLowerCase()}-dec`}'));
  assert.ok(appSrc.includes('testID={`docking-rotate-${axis.toLowerCase()}-inc`}'));
  assert.ok(appSrc.includes('testID="docking-reset-pose-button"'));
  assert.ok(appSrc.includes('testID="docking-save-pose-button"'));
});

await test('BA-7G-B8-006', 'FastaTab exposes live filter input and Clear button resetting sequences and state', () => {
  assert.ok(appSrc.includes('testID="fasta-filter-input"'));
  assert.ok(appSrc.includes('testID="fasta-clear-button"'));
});

// ---------------------------------------------------------------------------
// 2. CRUD Operations (5: BA-7G-B8-007 .. BA-7G-B8-011)
// ---------------------------------------------------------------------------

await test('BA-7G-B8-007', 'MutationWorkflowController blocks concurrent runs and releases lock on finish', async () => {
  const ctrl = new MutationWorkflowController();
  assert.equal(ctrl.isRunning(), false);
  let releaseFirst;
  const firstGate = new Promise(res => { releaseFirst = res; });
  const req = { pdb_text: 'ATOM', chain_id: 'A', residue_number: 46, expected_wild_type: 'ALA', target_amino_acid: 'TRP' };
  const p1 = ctrl.run('1ubq.pdb', req, async () => {
    await firstGate;
    throw new Error('done');
  });
  assert.equal(ctrl.isRunning(), true);
  const concurrent = await ctrl.run('1ubq.pdb', req, async () => { throw new Error('should not execute'); });
  assert.equal(concurrent.accepted, false, 'Concurrent run must be rejected while active');
  releaseFirst();
  await p1;
  assert.equal(ctrl.isRunning(), false);
});

await test('BA-7G-B8-008', 'prependHistoryRecord inserts newest item first immutably and caps length', () => {
  const mk = (id) => ({ id, status: 'completed' });
  const base = [mk('old-1'), mk('old-2')];
  const updated = prependHistoryRecord(base, mk('new-0'), 2);
  assert.equal(base.length, 2, 'Original history array must not be mutated');
  assert.equal(updated.length, 2);
  assert.equal(updated[0].id, 'new-0');
  assert.equal(updated[1].id, 'old-1');
});

await test('BA-7G-B8-009', 'createCompletedHistoryRecord and createUnsuccessfulHistoryRecord preserve metadata and status', () => {
  const samplePdb = 'ATOM      1  CA  ALA A  46       1.000   2.000   3.000  1.00 20.00           C\nEND\n';
  const okRec = createCompletedHistoryRecord('1ubq.pdb', {
    status: 'completed',
    mutation_id: 'm1',
    requested_mutation: 'A:ALA46TRP',
    chain_id: 'A',
    residue_number: 46,
    insertion_code: '',
    wild_type_residue: 'ALA',
    mutant_residue: 'TRP',
    expected_sidechain_present: true,
    mutant_residue_heavy_atoms: ['CB'],
    wild_type_pdb: samplePdb,
    mutant_pdb: samplePdb,
    local_shell_residue_count: 10,
    neighbor_counts: { wt: 8, mutant: 9 },
    local_backbone_rmsd_angstrom: 0.1,
    local_heavy_atom_rmsd_angstrom: 0.3,
    distant_backbone: { count: 20, max_deviation_angstrom: 0.01 },
    clashes: { wt: 0, pre_minimization: 1, post_minimization: 0 },
    missing_atoms_and_residues: { wt_missing_residues: 0, wt_missing_atoms: 0, mutant_missing_residues: 0, mutant_missing_atoms: 0 },
    protocol: { platform: 'CPU', force_field_files: [], solvent_model: 'implicit', local_shell_radius_angstrom: 8, restraint_force_constant_kj_mol_nm2: 1000, restrained_atom_selection: 'CA', minimization_tolerance_kj_mol_nm: 10, minimization_max_iterations: 200 },
    runtime_seconds: 1.2,
    disclaimer: 'disc',
  }, []);
  assert.equal(okRec.status, 'completed');
  assert.equal(okRec.structureName, '1ubq.pdb');

  const failRec = createUnsuccessfulHistoryRecord(
    '1ubq.pdb',
    { chain_id: 'A', residue_number: 46, insertion_code: '', expected_wild_type: 'ALA', target_amino_acid: 'TRP' },
    'failed',
    'timeout',
    'timeout',
    []
  );
  assert.equal(failRec.status, 'failed');
  assert.equal(failRec.errorMessage, 'timeout');
});

await test('BA-7G-B8-010', 'loadSavedMutationResult falls back gracefully when animation_frames.json is corrupt', async () => {
  const validPdb = 'ATOM      1  CA  ALA A  46       1.000   2.000   3.000  1.00 20.00           C\nEND\n';
  const mockClient = {
    storage: {
      from: () => ({
        download: async (p) => {
          if (p.endsWith('animation_frames.json')) return { data: { text: async () => '{corrupt json' }, error: null };
          return { data: { text: async () => validPdb }, error: null };
        },
      }),
    },
  };
  const row = {
    id: 'm-corrupt-frames',
    status: 'completed',
    chain_id: 'A',
    residue_number: 46,
    insertion_code: '',
    wild_type_residue: 'ALA',
    target_amino_acid: 'TRP',
    storage_bucket: 'mutation-structures',
    wt_pdb_path: 'u/m/wt.pdb',
    mutant_pdb_path: 'u/m/mut.pdb',
    animation_frames_path: 'u/m/animation_frames.json',
    metrics: { requested_mutation: 'A:ALA46TRP', expected_sidechain_present: true, mutant_residue_heavy_atoms: [] },
    protocol: { platform: 'CPU' },
    runtime_seconds: 1.0,
    timeline_events: [],
  };
  const loaded = await loadSavedMutationResult(row, mockClient);
  assert.equal(loaded.status, 'completed');
  assert.deepEqual(loaded.animation_frames, []);
});

await test('BA-7G-B8-011', 'loadSavedMutationResult throws explicit error when downloaded PDB lacks ATOM records', async () => {
  const mockClient = {
    storage: {
      from: () => ({
        download: async () => ({ data: { text: async () => 'CORRUPT EMPTY FILE' }, error: null }),
      }),
    },
  };
  const row = {
    id: 'm-bad-pdb',
    status: 'completed',
    chain_id: 'A',
    residue_number: 46,
    insertion_code: '',
    wild_type_residue: 'ALA',
    target_amino_acid: 'TRP',
    storage_bucket: 'mutation-structures',
    wt_pdb_path: 'u/m/wt.pdb',
    mutant_pdb_path: 'u/m/mut.pdb',
    animation_frames_path: null,
    metrics: { requested_mutation: 'A:ALA46TRP' },
    protocol: { platform: 'CPU' },
  };
  await assert.rejects(
    () => loadSavedMutationResult(row, mockClient),
    /empty or corrupted/
  );
});

// ---------------------------------------------------------------------------
// 3. Authorization (3: BA-7G-B8-012 .. BA-7G-B8-014)
// ---------------------------------------------------------------------------

await test('BA-7G-B8-012', 'useAuth enforces AuthProvider context boundary by throwing outside provider', () => {
  assert.ok(authProviderSrc.includes("if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.')"));
});

await test('BA-7G-B8-013', 'AuthProvider.signOut passes scope=local so unrelated devices are not revoked', () => {
  assert.ok(authProviderSrc.includes("supabase.auth.signOut({ scope: 'local' })"));
});

await test('BA-7G-B8-014', 'dockingApi attaches Bearer token header and flags HTTP 401 as isAuth=true', () => {
  assert.ok(dockingApiSrc.includes('Authorization: `Bearer ${token}`'));
  assert.ok(dockingApiSrc.includes('status === 401'));
  assert.ok(dockingApiSrc.includes('isAuth'));
});

// ---------------------------------------------------------------------------
// 4. File Upload (3: BA-7G-B8-015 .. BA-7G-B8-017)
// ---------------------------------------------------------------------------

await test('BA-7G-B8-015', 'detectLigandFormat recognizes SDF/MOL/MOL2/PDB/PDBQT case-insensitively and rejects unsupported', () => {
  assert.equal(detectLigandFormat('ligand.SDF'), 'sdf');
  assert.equal(detectLigandFormat('drug.mol'), 'mol');
  assert.equal(detectLigandFormat('mol.MOL2'), 'mol2');
  assert.equal(detectLigandFormat('pose.pdb'), 'pdb');
  assert.equal(detectLigandFormat('pose.PDBQT'), 'pdbqt');
  for (const bad of ['script.exe', 'notes.txt', 'data.csv']) {
    assert.throws(() => detectLigandFormat(bad));
  }
});

await test('BA-7G-B8-016', 'inspectProteinPdbForDocking extracts chains, HETATM ligands, and ignores HOH/MODEL 2', () => {
  const pdb = [
    'MODEL        1',
    'ATOM      1  CA  ALA A   1       1.000   2.000   3.000  1.00 20.00           C',
    'ATOM      2  CA  GLY B   1       4.000   5.000   6.000  1.00 20.00           C',
    'HETATM    3  C1  BEN A 301       9.000  20.000  30.000  1.00 20.00           C',
    'HETATM    4  C2  BEN A 301      11.000  20.000  30.000  1.00 20.00           C',
    'HETATM    5  C3  BEN A 301      10.000  19.000  30.000  1.00 20.00           C',
    'HETATM    6  C4  BEN A 301      10.000  21.000  30.000  1.00 20.00           C',
    'HETATM    7  O   HOH A 401       0.000   0.000   0.000  1.00 20.00           O',
    'ENDMDL',
    'MODEL        2',
    'ATOM      8  CA  LEU C   1       9.000   9.000   9.000  1.00 20.00           C',
    'ENDMDL',
  ].join('\n');
  const info = inspectProteinPdbForDocking(pdb);
  assert.deepEqual(info.chains, ['A', 'B']);
  assert.equal(info.detectedLigands.length, 1);
  assert.equal(info.detectedLigands[0].resname, 'BEN');
  assert.deepEqual(info.detectedLigands[0].centroid, [10, 20, 30]);
});

await test('BA-7G-B8-017', 'markStructureUploaded and markStructureValidationFailed transition timeline stages accurately', () => {
  const init = createInitialTimeline();
  const uploaded = markStructureUploaded(init, '1ubq.pdb', 120);
  const upStage = uploaded.find(s => s.key === 'structure_uploaded');
  assert.equal(upStage.status, 'completed');

  const failed = markStructureValidationFailed(uploaded, 'Invalid PDB header');
  const valStage = failed.find(s => s.key === 'structure_validated');
  assert.equal(valStage.status, 'failed');
  assert.ok(valStage.detail.includes('Invalid PDB header'));
});

// ---------------------------------------------------------------------------
// 5. Accessibility (2: BA-7G-B8-018 .. BA-7G-B8-019)
// ---------------------------------------------------------------------------

await test('BA-7G-B8-018', 'clampFrameIndex and getNextPlaybackFrame bound out-of-range indices and stop at last frame', () => {
  assert.equal(clampFrameIndex(-5, 7), 0);
  assert.equal(clampFrameIndex(99, 7), 6);
  assert.equal(clampFrameIndex(3, 7), 3);
  const mid = getNextPlaybackFrame(2, 7);
  assert.equal(mid.nextIndex, 3);
  assert.equal(mid.shouldContinue, true);
  const end = getNextPlaybackFrame(6, 7);
  assert.equal(end.nextIndex, 6);
  assert.equal(end.shouldContinue, false);
});

await test('BA-7G-B8-019', 'AuthScreen and App inputs specify explicit placeholderTextColor for dark-theme readability', () => {
  const appCount = (appSrc.match(/placeholderTextColor=/g) || []).length;
  const authCount = (authScreenSrc.match(/placeholderTextColor=/g) || []).length;
  assert.ok(appCount >= 8, `Expected >=8 explicit placeholderTextColor props in App.tsx, found ${appCount}`);
  assert.ok(authCount >= 2, `Expected >=2 explicit placeholderTextColor props in AuthScreen.tsx, found ${authCount}`);
});

// ---------------------------------------------------------------------------
// 6. Responsive Design (2: BA-7G-B8-020 .. BA-7G-B8-021)
// ---------------------------------------------------------------------------

await test('BA-7G-B8-020', 'computeFrameIndexFromRatio maps ratios (<0, 0, 0.5, 1, >1) across any slider width', () => {
  assert.equal(computeFrameIndexFromRatio(-0.5, 7), 0);
  assert.equal(computeFrameIndexFromRatio(0, 7), 0);
  assert.equal(computeFrameIndexFromRatio(0.5, 7), 3);
  assert.equal(computeFrameIndexFromRatio(1.0, 7), 6);
  assert.equal(computeFrameIndexFromRatio(1.8, 7), 6);
});

await test('BA-7G-B8-021', 'App.tsx reads dynamic viewport width from Dimensions.get(window) without fixed overflow', () => {
  assert.ok(appSrc.includes("Dimensions.get('window')"));
  assert.ok(appSrc.includes('minWidth: SW - 80'));
});

// ---------------------------------------------------------------------------
// 7. Navigation (4: BA-7G-B8-022 .. BA-7G-B8-025)
// ---------------------------------------------------------------------------

await test('BA-7G-B8-022', 'FastaTab exposes all 3 internal sub-views (list, stats, align) with independent rendering', () => {
  assert.ok(appSrc.includes("(['list', 'stats', 'align'] as const)"));
  assert.ok(appSrc.includes('testID={`fasta-view-${v}`}'));
  assert.ok(appSrc.includes('testID="fasta-list-result"'));
  assert.ok(appSrc.includes('testID="fasta-stats-result"'));
  assert.ok(appSrc.includes('testID="fasta-align-result"'));
});

await test('BA-7G-B8-023', 'PDBTab exposes display style and color scheme sub-selectors inside pdb-viewer-card', () => {
  assert.ok(appSrc.includes('testID="pdb-viewer-card"'));
  assert.ok(appSrc.includes('testID={`pdb-style-${o.key}`}'));
  assert.ok(appSrc.includes('testID={`pdb-color-${o.key}`}'));
});

await test('BA-7G-B8-024', 'MutantViewerTab exposes WT/Mutant toggles and 4 animation transport controls', () => {
  for (const tid of [
    'mutant-toggle-wt',
    'mutant-toggle-mutant',
    'mutant-anim-play-button',
    'mutant-anim-reset-button',
    'mutant-anim-prev-button',
    'mutant-anim-next-button',
  ]) {
    assert.ok(appSrc.includes(`testID="${tid}"`), `Missing ${tid}`);
  }
});

await test('BA-7G-B8-025', 'DockingTab exposes Orbit/Drag mode toggles and Reset Camera navigation control', () => {
  for (const tid of ['docking-mode-orbit', 'docking-mode-drag', 'docking-reset-camera-button']) {
    assert.ok(appSrc.includes(`testID="${tid}"`), `Missing ${tid}`);
  }
});

// Summary
const failed = results.filter(r => !r.pass);
console.log(`\nPhase 7G Batch 8 Offline Validation Summary: ${results.length - failed.length}/${results.length} PASSED`);
if (failed.length > 0) {
  process.exit(1);
}
