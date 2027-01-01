/**
 * Automated validation for Protein Structural Mutation Animation Timeline.
 * Tests actual src/services/mutationAnimation.ts logic + App.tsx Web/Android integration.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const ROOT = process.cwd();
const animSrc = fs.readFileSync(path.join(ROOT, 'src/services/mutationAnimation.ts'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');

const transpiled = ts.transpileModule(animSrc, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText;

const mod = { exports: {} };
vm.runInNewContext(transpiled, {
  module: mod,
  exports: mod.exports,
  JSON,
  Math,
  Number,
  Array,
  Object,
  String,
  Boolean,
});

const {
  buildStructuralAnimationSequence,
  clampFrameIndex,
  computeFrameIndexFromRatio,
  getNextPlaybackFrame,
  buildMultiFrameMutantHTML,
} = mod.exports;

const WT_PDB = 'ATOM      1  CA  ALA A  46       1.000   2.000   3.000  1.00 10.00           C\nEND\n';
const MUT0_PDB = 'ATOM      1  CA  TRP A  46       1.000   2.000   3.000  1.00 10.00           C\nEND\n';
const MUT1_PDB = 'ATOM      1  CA  TRP A  46       1.050   2.020   3.010  1.00 10.00           C\nEND\n';
const MUT2_PDB = 'ATOM      1  CA  TRP A  46       1.080   2.040   3.015  1.00 10.00           C\nEND\n';

function makeResponse(withFrames = true) {
  return {
    status: 'completed',
    mutation_id: 'anim-test-1234',
    requested_mutation: 'A:ALA46TRP',
    chain_id: 'A',
    residue_number: 46,
    insertion_code: '',
    wild_type_residue: 'ALA',
    mutant_residue: 'TRP',
    expected_sidechain_present: true,
    mutant_residue_heavy_atoms: ['C', 'CA', 'CB', 'CD1', 'CD2', 'CE2', 'CE3', 'CG', 'CH2', 'CZ2', 'CZ3', 'N', 'NE1', 'O'],
    wild_type_pdb: WT_PDB,
    mutant_pdb: MUT2_PDB,
    local_shell_residue_count: 14,
    neighbor_counts: { radius_angstrom: 8.0, wild_type: 13, mutant: 14 },
    local_backbone_rmsd_angstrom: 0.089,
    local_heavy_atom_rmsd_angstrom: 0.214,
    distant_backbone: {
      wild_type_rmsd_angstrom: 0.012,
      wild_type_max_disp_angstrom: 0.031,
      mutant_rmsd_angstrom: 0.013,
      mutant_max_disp_angstrom: 0.034,
    },
    clashes: { cutoff_angstrom: 2.0, wild_type_before: 1, wild_type_after: 0, mutant_before: 4, mutant_after: 0 },
    missing_atoms_and_residues: { wild_type_missing_residues: 0, wild_type_missing_atoms: 0, mutant_missing_residues: 0, mutant_missing_atoms: 0 },
    protocol: {
      platform: 'CPU',
      force_field_files: ['amber14/protein.ff14SB.xml', 'implicit/gbn2.xml'],
      solvent_model: 'GBn2 implicit solvent',
      local_shell_radius_angstrom: 8.0,
      restraint_force_constant_kj_mol_nm2: 1000.0,
      restrained_atom_selection: 'Backbone heavy atoms outside 8.0 A',
      minimization_tolerance_kj_mol_nm: 10.0,
      minimization_max_iterations: 500,
    },
    runtime_seconds: 37.5,
    disclaimer: 'Local reconstruction only.',
    animation_frames: withFrames
      ? [
          { index: 0, label: 'Wild-Type (ALA46)', stage: 'wild_type', residue_name: 'ALA', iteration: 0, local_clashes: 0, description: 'WT', pdb_text: WT_PDB },
          { index: 1, label: 'Mutant Placed (TRP46, pre-min)', stage: 'mutant_initial', residue_name: 'TRP', iteration: 0, local_clashes: 4, description: 'Pre-min', pdb_text: MUT0_PDB },
          { index: 2, label: 'OpenMM Relaxation (step 1, <=10 iter)', stage: 'mutant_relaxation', residue_name: 'TRP', iteration: 10, local_clashes: 1, description: 'Step 1', pdb_text: MUT1_PDB },
          { index: 3, label: 'Final Minimized Mutant (TRP46)', stage: 'mutant_final', residue_name: 'TRP', iteration: 500, local_clashes: 0, description: 'Final', pdb_text: MUT2_PDB },
        ]
      : [],
    animation_protocol_note: withFrames
      ? 'Genuine OpenMM L-BFGS restrained local energy-minimization checkpoints on CPU; not a physical MD trajectory.'
      : '',
  };
}

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, pass: true });
    console.log(`[PASS] ${name}`);
  } catch (err) {
    results.push({ name, pass: false, err });
    console.error(`[FAIL] ${name}: ${err.message}`);
  }
}

test('1. Multi-frame OpenMM sequence preserves WT -> pre-min -> relaxation -> final mutant order', () => {
  const seq = buildStructuralAnimationSequence(makeResponse(true));
  assert.equal(seq.frames.length, 4);
  assert.equal(seq.hasRealIntermediates, true);
  assert.equal(seq.mutationTransitionLabel, 'ALA46 → TRP46');
  assert.equal(seq.frames[0].stage, 'wild_type');
  assert.equal(seq.frames[0].residue_name, 'ALA');
  assert.equal(seq.frames[3].stage, 'mutant_final');
  assert.equal(seq.frames[3].residue_name, 'TRP');
  assert.ok(seq.protocolNote.toLowerCase().includes('not a physical'));
});

test('2. Endpoint-only fallback never interpolates coordinates and labels endpoint comparison honestly', () => {
  const seq = buildStructuralAnimationSequence(makeResponse(false));
  assert.equal(seq.frames.length, 2);
  assert.equal(seq.hasRealIntermediates, false);
  assert.equal(seq.frames[0].pdb_text, WT_PDB);
  assert.equal(seq.frames[1].pdb_text, MUT2_PDB);
  assert.ok(seq.protocolNote.toLowerCase().includes('endpoint comparison'));
});

test('3. Horizontal slider ratio maps accurately to frame indices and clamps out-of-range values', () => {
  assert.equal(computeFrameIndexFromRatio(-0.2, 5), 0);
  assert.equal(computeFrameIndexFromRatio(0, 5), 0);
  assert.equal(computeFrameIndexFromRatio(0.5, 5), 2);
  assert.equal(computeFrameIndexFromRatio(1, 5), 4);
  assert.equal(computeFrameIndexFromRatio(1.5, 5), 4);
  assert.equal(clampFrameIndex(-3, 4), 0);
  assert.equal(clampFrameIndex(99, 4), 3);
});

test('4. Play/Pause step progression advances frame-by-frame and stops cleanly at final mutant frame', () => {
  let idx = 0;
  const visited = [idx];
  while (true) {
    const step = getNextPlaybackFrame(idx, 4);
    idx = step.nextIndex;
    visited.push(idx);
    if (!step.shouldContinue) break;
  }
  assert.deepEqual(visited, [0, 1, 2, 3]);
  const endStep = getNextPlaybackFrame(3, 4);
  assert.equal(endStep.nextIndex, 3);
  assert.equal(endStep.shouldContinue, false);
});

test('5. 3Dmol multi-frame HTML preserves camera view, highlights mutation site, and supports Web + Android messaging', () => {
  const seq = buildStructuralAnimationSequence(makeResponse(true));
  const html = buildMultiFrameMutantHTML(seq.frames, 'A', 46, seq.mutationTransitionLabel, 0);
  assert.ok(html.includes('viewer.getView()'), 'must preserve user camera view across frames');
  assert.ok(html.includes('viewer.setView(savedView)'), 'must restore saved camera view');
  assert.ok(html.includes('window.addEventListener("message"'), 'must support Web iframe postMessage');
  assert.ok(html.includes('window.showFrame = showFrame;'), 'must support Android WebView injectJavaScript');
  assert.ok(html.includes('ALA46 → TRP46'), 'must show residue identity change');
  assert.ok(html.includes('#00e5c0') && html.includes('#f9a825'), 'must highlight WT and mutant site colors');
  assert.ok(!/Math\.sin|Math\.cos|Math\.random/.test(html), 'must not contain random or sin/cos coordinate jitter');
});

test('6. App.tsx integrates Play/Pause/Reset controls, horizontal slider, WT/Mutant sync, and Web/Android frameCommand', () => {
  assert.ok(appSrc.includes('STRUCTURAL TRANSITION TIMELINE'));
  assert.ok(appSrc.includes('⏸ Pause') && appSrc.includes('▶ Play'));
  assert.ok(appSrc.includes('⏮ Reset'));
  assert.ok(appSrc.includes('frameCommand={safeFrameIdx}'));
  assert.ok(appSrc.includes("postMessage({ type: 'SET_FRAME', index: frameCommand }"));
  assert.ok(appSrc.includes('injectJavaScript(`window.showFrame && window.showFrame(${frameCommand}); true;`)'));
  assert.ok(appSrc.includes('BACKEND EXECUTION LOG (INTERNAL)'));
  assert.ok(appSrc.includes('SAVED MUTATION HISTORY'));
});

test('7. srcDoc iframe origin resolver validates ev.source === window.parent and rejects arbitrary origins', () => {
  const seq = buildStructuralAnimationSequence(makeResponse(true));
  const html = buildMultiFrameMutantHTML(seq.frames, 'A', 46, seq.mutationTransitionLabel, 0);
  assert.ok(html.includes('function getExpectedParentOrigin()'), 'must resolve expected parent origin inside srcDoc');
  assert.ok(html.includes('window.parent.location.origin'), 'must check window.parent.location.origin when srcDoc origin is null');
  assert.ok(html.includes('document.referrer'), 'must support document.referrer origin fallback');
  assert.ok(html.includes('ev.source !== window.parent || !expectedOrigin || ev.origin !== expectedOrigin'), 'must enforce strict source and origin checks');
  assert.ok(!html.includes("postMessage(obj, '*')"), 'must never use wildcard targetOrigin');
});

const passed = results.filter(r => r.pass).length;
console.log(`\nStructural Mutation Animation Validation Summary: ${passed}/${results.length} PASSED`);
if (passed !== results.length) process.exit(1);
