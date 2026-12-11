/**
 * Automated validation for Mutation Timeline, Cancellation, Duplicate Guard, and Session History.
 * Transpiles and executes actual TypeScript modules:
 *   - src/services/mutationApi.ts
 *   - src/services/mutationTimeline.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const ROOT = process.cwd();

function loadTsModule(relPath, extraMocks = {}) {
  const fullPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  const dir = path.dirname(fullPath);

  const customRequire = (spec) => {
    if (spec in extraMocks) return extraMocks[spec];
    if (spec.startsWith('.')) {
      const base = path.resolve(dir, spec);
      for (const candidate of [base + '.ts', base + '.tsx', base + '.js', base]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return loadTsModule(path.relative(ROOT, candidate), extraMocks);
        }
      }
    }
    throw new Error(`Unexpected require in test sandbox: ${spec}`);
  };

  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: customRequire,
    process,
    console,
    setTimeout,
    clearTimeout,
    AbortController,
    AbortSignal,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Error,
    Number,
    String,
    Object,
    Array,
    Promise,
  };
  vm.runInNewContext(transpiled, sandbox, { filename: fullPath });
  return mod.exports;
}

const supabaseMock = {
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      refreshSession: async () => ({ data: { session: null }, error: null }),
    },
  },
};

const apiMod = loadTsModule('src/services/mutationApi.ts', { '../lib/supabase': supabaseMock });
const tlMod = loadTsModule('src/services/mutationTimeline.ts', {
  '../lib/supabase': supabaseMock,
  './mutationApi': apiMod,
});

const {
  MutationApiError,
  requestStructuralMutation,
} = apiMod;

const {
  MutationWorkflowController,
  createInitialTimeline,
  markStructureUploaded,
  markMutationRequestStarted,
  markMutationRequestSucceeded,
} = tlMod;

const SAMPLE_PDB = [
  'ATOM      1  N   ALA A  46       1.000   2.000   3.000  1.00 10.00           N',
  'ATOM      2  CA  ALA A  46       2.000   2.000   3.000  1.00 10.00           C',
  'END',
].join('\n');

const SAMPLE_PAYLOAD = {
  pdb_text: SAMPLE_PDB,
  chain_id: 'A',
  residue_number: 46,
  insertion_code: '',
  expected_wild_type: 'ALA',
  target_amino_acid: 'TRP',
};

function makeSuccessResponse(mutationId = 'mut-1111-2222') {
  const now = new Date().toISOString();
  return {
    status: 'completed',
    mutation_id: mutationId,
    requested_mutation: 'A:ALA46TRP',
    chain_id: 'A',
    residue_number: 46,
    insertion_code: '',
    wild_type_residue: 'ALA',
    mutant_residue: 'TRP',
    expected_sidechain_present: true,
    mutant_residue_heavy_atoms: ['C', 'CA', 'CB', 'CD1', 'CD2', 'CE2', 'CE3', 'CG', 'CH2', 'CZ2', 'CZ3', 'N', 'NE1', 'O'],
    wild_type_pdb: SAMPLE_PDB,
    mutant_pdb: SAMPLE_PDB.replace(/ALA/g, 'TRP'),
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
    clashes: {
      cutoff_angstrom: 2.0,
      wild_type_before: 1,
      wild_type_after: 0,
      mutant_before: 4,
      mutant_after: 0,
    },
    missing_atoms_and_residues: {
      wild_type_missing_residues: 0,
      wild_type_missing_atoms: 0,
      mutant_missing_residues: 0,
      mutant_missing_atoms: 0,
    },
    protocol: {
      platform: 'CPU',
      force_field_files: ['amber14/protein.ff14SB.xml', 'implicit/gbn2.xml'],
      solvent_model: 'GBn2 implicit solvent',
      local_shell_radius_angstrom: 8.0,
      restraint_force_constant_kj_mol_nm2: 1000.0,
      restrained_atom_selection: 'Backbone heavy atoms outside 8.0 A local shell',
      minimization_tolerance_kj_mol_nm: 10.0,
      minimization_max_iterations: 500,
    },
    runtime_seconds: 36.2,
    disclaimer: 'Local reconstruction only.',
    timeline_events: [
      { key: 'structure_validated', label: 'Structure validated', status: 'completed', started_at: now, completed_at: now, duration_ms: 12, detail: 'PDB verified.' },
      { key: 'mutation_params_validated', label: 'Mutation parameters validated', status: 'completed', started_at: now, completed_at: now, duration_ms: 4, detail: 'Chain A:46 ALA->TRP verified.' },
      { key: 'wt_prepared', label: 'Wild-type structure prepared', status: 'completed', started_at: now, completed_at: now, duration_ms: 820, detail: 'WT prepared.' },
      { key: 'mutant_generated', label: 'Mutant structure generated', status: 'completed', started_at: now, completed_at: now, duration_ms: 910, detail: 'TRP side chain rebuilt.' },
      { key: 'local_environment_prepared', label: 'Local environment & force field prepared', status: 'completed', started_at: now, completed_at: now, duration_ms: 65, detail: '14 residues in 8.0 A shell.' },
      { key: 'energy_minimization_completed', label: 'Restrained local minimization completed', status: 'completed', started_at: now, completed_at: now, duration_ms: 34100, detail: 'CPU minimization completed.' },
      { key: 'metrics_calculated', label: 'Structural metrics calculated', status: 'completed', started_at: now, completed_at: now, duration_ms: 110, detail: 'RMSD and clashes computed.' },
    ],
  };
}

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, pass: true });
    console.log(`[PASS] ${name}`);
  } catch (err) {
    results.push({ name, pass: false, err });
    console.error(`[FAIL] ${name}: ${err.message}`);
  }
}

await test('1. Empty history & initial pending timeline', async () => {
  const ctrl = new MutationWorkflowController();
  assert.equal(Array.isArray(ctrl.getHistory()), true);
  assert.equal(ctrl.getHistory().length, 0);
  const tl = ctrl.getTimeline();
  assert.equal(tl.length, 10);
  assert.ok(tl.every(s => s.status === 'pending'));
});

await test('2. Stage transitions: upload -> in-flight (no premature completion) -> success', async () => {
  const uploaded = markStructureUploaded('1UBQ.pdb', 76);
  assert.equal(uploaded[0].status, 'completed');
  assert.equal(uploaded[1].status, 'completed');
  assert.ok(uploaded.slice(2).every(s => s.status === 'pending'));

  const started = markMutationRequestStarted(uploaded, 'Chain A · ALA46 → TRP');
  assert.equal(started.find(s => s.key === 'mutation_params_validated').status, 'completed');
  assert.equal(started.find(s => s.key === 'wt_prepared').status, 'active');
  // Downstream backend stages must stay pending while in-flight (no fake progress)
  for (const k of ['mutant_generated', 'local_environment_prepared', 'energy_minimization_completed', 'metrics_calculated', 'result_returned', 'visualization_ready']) {
    assert.equal(started.find(s => s.key === k).status, 'pending', `Stage ${k} must remain pending while in-flight`);
  }

  const finished = markMutationRequestSucceeded(started, makeSuccessResponse());
  assert.ok(finished.every(s => s.status === 'completed'));
  assert.equal(finished.find(s => s.key === 'energy_minimization_completed').durationMs, 34100);
});

await test('3. Successful mutation updates timeline and records history with real metrics', async () => {
  const ctrl = new MutationWorkflowController();
  ctrl.onStructureUploaded('1UBQ.pdb', 76);
  const res = await ctrl.run('1UBQ.pdb', SAMPLE_PAYLOAD, async () => makeSuccessResponse('mut-ok-1'));
  assert.equal(res.accepted, true);
  assert.equal(res.error, undefined);
  assert.ok(res.timeline.every(s => s.status === 'completed'));
  assert.equal(res.history.length, 1);
  assert.equal(res.history[0].id, 'mut-ok-1');
  assert.equal(res.history[0].status, 'completed');
  assert.equal(res.history[0].metrics.localShellResidueCount, 14);
  assert.equal(res.history[0].metrics.localBackboneRmsdAngstrom, 0.089);
  assert.equal(res.history[0].metrics.clashesMutantBefore, 4);
  assert.equal(res.history[0].metrics.clashesMutantAfter, 0);
});

await test('4. Failed mutation (server error) marks backend stage failed & records error history', async () => {
  const ctrl = new MutationWorkflowController();
  ctrl.onStructureUploaded('1UBQ.pdb', 76);
  const res = await ctrl.run('1UBQ.pdb', SAMPLE_PAYLOAD, async () => {
    throw new MutationApiError('server', 'Structural mutation modelling failed.', 500);
  });
  assert.equal(res.accepted, true);
  assert.equal(res.error.kind, 'server');
  assert.equal(res.timeline.find(s => s.key === 'wt_prepared').status, 'failed');
  assert.equal(res.timeline.find(s => s.key === 'wt_prepared').detail, 'Structural mutation modelling failed.');
  assert.equal(res.timeline.find(s => s.key === 'result_returned').status, 'pending');
  assert.equal(res.history[0].status, 'failed');
  assert.equal(res.history[0].errorMessage, 'Structural mutation modelling failed.');
});

await test('5. Cancelled mutation via AbortController marks stage cancelled & records history', async () => {
  const ctrl = new MutationWorkflowController();
  ctrl.onStructureUploaded('1UBQ.pdb', 76);
  const runPromise = ctrl.run('1UBQ.pdb', SAMPLE_PAYLOAD, async (_req, { signal }) => {
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        reject(new MutationApiError('cancelled', 'Mutation request was cancelled.'));
      });
    });
  });
  assert.equal(ctrl.isRunning(), true);
  assert.equal(ctrl.cancel(), true);
  const res = await runPromise;
  assert.equal(ctrl.isRunning(), false);
  assert.equal(res.error.kind, 'cancelled');
  assert.equal(res.timeline.find(s => s.key === 'wt_prepared').status, 'cancelled');
  assert.equal(res.timeline.find(s => s.key === 'visualization_ready').status, 'pending');
  assert.equal(res.history[0].status, 'cancelled');
});

await test('6. Invalid mutation input fails at mutation_params_validated stage', async () => {
  const ctrl = new MutationWorkflowController();
  ctrl.onStructureUploaded('1UBQ.pdb', 76);
  const badPayload = { ...SAMPLE_PAYLOAD, target_amino_acid: 'ALA' };
  const res = await ctrl.run('1UBQ.pdb', badPayload, async (req, opts) =>
    requestStructuralMutation(req, { ...opts, baseUrl: 'http://localhost:8000', tokenProvider: async () => 'tok' })
  );
  assert.equal(res.error.kind, 'validation');
  assert.equal(res.timeline.find(s => s.key === 'mutation_params_validated').status, 'failed');
  assert.equal(res.timeline.find(s => s.key === 'wt_prepared').status, 'pending');
  assert.equal(res.history[0].status, 'failed');
});

await test('7. Duplicate request prevention blocks concurrent run while active', async () => {
  const ctrl = new MutationWorkflowController();
  ctrl.onStructureUploaded('1UBQ.pdb', 76);
  let calls = 0;
  let release;
  const p1 = ctrl.run('1UBQ.pdb', SAMPLE_PAYLOAD, async () => {
    calls += 1;
    await new Promise(r => { release = r; });
    return makeSuccessResponse('mut-dup-1');
  });
  const p2 = await ctrl.run('1UBQ.pdb', SAMPLE_PAYLOAD, async () => {
    calls += 1;
    return makeSuccessResponse('mut-dup-2');
  });
  assert.equal(p2.accepted, false);
  assert.equal(calls, 1);
  release();
  const r1 = await p1;
  assert.equal(r1.accepted, true);
  assert.equal(calls, 1);
  assert.equal(ctrl.getHistory().length, 1);
});

await test('8. Missing authentication fails with auth error kind and records failure', async () => {
  const ctrl = new MutationWorkflowController();
  ctrl.onStructureUploaded('1UBQ.pdb', 76);
  const res = await ctrl.run('1UBQ.pdb', SAMPLE_PAYLOAD, async (req, opts) =>
    requestStructuralMutation(req, { ...opts, baseUrl: 'http://localhost:8000' })
  );
  assert.equal(res.error.kind, 'auth');
  assert.equal(res.timeline.find(s => s.key === 'wt_prepared').status, 'failed');
  assert.equal(res.history[0].errorKind, 'auth');
});

await test('9. History retrieval maintains newest-first order across multiple runs', async () => {
  const ctrl = new MutationWorkflowController();
  ctrl.onStructureUploaded('1UBQ.pdb', 76);
  await ctrl.run('1UBQ.pdb', SAMPLE_PAYLOAD, async () => makeSuccessResponse('mut-first'));
  await ctrl.run('1UBQ.pdb', SAMPLE_PAYLOAD, async () => makeSuccessResponse('mut-second'));
  const hist = ctrl.getHistory();
  assert.equal(hist.length, 2);
  assert.equal(hist[0].id, 'mut-second');
  assert.equal(hist[1].id, 'mut-first');
});

await test('10. Structure validation failure marks structure_validated failed', async () => {
  const ctrl = new MutationWorkflowController();
  const tl = ctrl.onStructureValidationFailed('broken.pdb', 'No CA atoms found.');
  assert.equal(tl[0].status, 'completed');
  assert.equal(tl[1].status, 'failed');
  assert.equal(tl[1].detail, 'No CA atoms found.');
  assert.ok(tl.slice(2).every(s => s.status === 'pending'));
});

const passed = results.filter(r => r.pass).length;
console.log(`\nMutation Timeline Validation Summary: ${passed}/${results.length} PASSED`);
if (passed !== results.length) process.exit(1);
