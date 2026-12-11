/**
 * Phase 5F Frontend Docking Integration Validation Suite:
 * Tests actual src/services/dockingApi.ts, src/services/dockingViewer.ts, and App.tsx DockingTab wiring.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const ROOT = process.cwd();

function loadTsModule(relPath, mocks = {}) {
  const fullPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;

  const mod = { exports: {} };
  const dir = path.dirname(fullPath);
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: (spec) => {
      if (spec in mocks) return mocks[spec];
      if (spec.startsWith('.')) {
        const base = path.resolve(dir, spec);
        for (const cand of [base + '.ts', base + '.js', base]) {
          if (fs.existsSync(cand)) return loadTsModule(path.relative(ROOT, cand), mocks);
        }
      }
      throw new Error(`Unexpected require: ${spec}`);
    },
    process,
    console,
    setTimeout,
    clearTimeout,
    AbortController,
    AbortSignal,
    JSON,
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    Error,
    Promise,
    Date,
  };
  vm.runInNewContext(transpiled, sandbox, { filename: fullPath });
  return mod.exports;
}

const supabaseMock = {
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'mock-jwt-token' } }, error: null }),
      refreshSession: async () => ({ data: { session: null }, error: null }),
    },
  },
};

const apiMod = loadTsModule('src/services/dockingApi.ts', { '../lib/supabase': supabaseMock });
const viewerMod = loadTsModule('src/services/dockingViewer.ts', {});
const appSrc = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');

const { detectLigandFormat, inspectProteinPdbForDocking, DebouncedPoseScorer, prepareDockingSession } = apiMod;
const { eulerXYZToMatrix, applyRigidTransformToCoords, buildInteractiveDockingHTML } = viewerMod;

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

await test('1. detectLigandFormat accepts SDF/MOL/MOL2/PDB/PDBQT and rejects unsupported formats', async () => {
  assert.equal(detectLigandFormat('benzamidine.sdf'), 'sdf');
  assert.equal(detectLigandFormat('lig.MOL2'), 'mol2');
  assert.equal(detectLigandFormat('lig.pdbqt'), 'pdbqt');
  assert.equal(detectLigandFormat('lig.pdb'), 'pdb');
  assert.equal(detectLigandFormat('lig.mol'), 'mol');
  assert.throws(() => detectLigandFormat('notes.txt'), /Unsupported ligand/);
});

await test('2. Client rigid-body SO(3) rotation + translation preserves all pairwise distances (<1e-10 A)', async () => {
  const coords = [[0, 0, 0], [1.4, 0, 0], [0.7, 1.2, 0.3], [-0.5, 0.8, 1.1]];
  const R = eulerXYZToMatrix(37.5, -62.0, 114.2);
  // Check det(R) == +1
  const det =
    R[0][0] * (R[1][1] * R[2][2] - R[1][2] * R[2][1]) -
    R[0][1] * (R[1][0] * R[2][2] - R[1][2] * R[2][0]) +
    R[0][2] * (R[1][0] * R[2][1] - R[1][1] * R[2][0]);
  assert.ok(Math.abs(det - 1.0) < 1e-10, `det(R) must be +1, got ${det}`);

  const moved = applyRigidTransformToCoords(coords, [3.2, -1.7, 4.5], [37.5, -62.0, 114.2]);
  for (let i = 0; i < coords.length; i++) {
    for (let j = i + 1; j < coords.length; j++) {
      const d0 = Math.hypot(coords[i][0] - coords[j][0], coords[i][1] - coords[j][1], coords[i][2] - coords[j][2]);
      const d1 = Math.hypot(moved[i][0] - moved[j][0], moved[i][1] - moved[j][1], moved[i][2] - moved[j][2]);
      assert.ok(Math.abs(d1 - d0) < 1e-10, `distance drift ${Math.abs(d1 - d0)}`);
    }
  }
});

await test('3. DebouncedPoseScorer debounces rapid moves, aborts prior request, and ignores stale pose_seq', async () => {
  const scorer = new DebouncedPoseScorer(30);
  const scoredSeqs = [];
  let abortedCount = 0;

  // Schedule 3 rapid moves: only #3 should execute after debounce
  for (let k = 0; k < 3; k++) {
    scorer.schedule(
      seq => ({ session_id: 's1', pose_seq: seq, transform: { translation: [k, 0, 0], rotation_euler_deg: [0, 0, 0] } }),
      async (req, signal) => {
        signal.addEventListener('abort', () => { abortedCount++; });
        return { pose_seq: req.pose_seq, vina_score: { total_kcal_mol: -5.5 } };
      },
      {
        onScoringStart: () => {},
        onScored: resp => scoredSeqs.push(resp.pose_seq),
        onError: e => { throw e; },
      }
    );
  }
  await new Promise(r => setTimeout(r, 80));
  assert.equal(scoredSeqs.length, 1);
  assert.equal(scoredSeqs[0], 3);

  // Now simulate out-of-order stale response (pose_seq=2 arriving after pose_seq=3)
  scorer.schedule(
    seq => ({ session_id: 's1', pose_seq: seq, transform: { translation: [0, 0, 0], rotation_euler_deg: [0, 0, 0] } }),
    async () => ({ pose_seq: 2, vina_score: { total_kcal_mol: -1.0 } }),
    {
      onScoringStart: () => {},
      onScored: resp => scoredSeqs.push(resp.pose_seq),
      onError: e => { throw e; },
    },
    true
  );
  await new Promise(r => setTimeout(r, 20));
  assert.equal(scoredSeqs.length, 1, 'stale pose_seq=2 must be discarded');
  assert.equal(abortedCount, 1, 'subsequent schedule must abort previous controller');
});

await test('4. Authenticated Bearer header sent on prepareDockingSession', async () => {
  let seenAuth = '';
  let seenUrl = '';
  await prepareDockingSession(
    { protein_pdb: 'ATOM 1', ligand_text: 'SDF' },
    {
      baseUrl: 'http://localhost:8000',
      fetchImpl: async (url, init) => {
        seenUrl = String(url);
        seenAuth = init.headers.Authorization;
        return { ok: true, json: async () => ({ status: 'prepared', session_id: 's1' }) };
      },
    }
  );
  assert.equal(seenUrl, 'http://localhost:8000/api/v1/docking/prepare');
  assert.equal(seenAuth, 'Bearer mock-jwt-token');
});

await test('5. Interactive 3Dmol HTML preserves camera view, draws binding box, locks camera in Drag mode, and supports Web + Android messaging', async () => {
  const html = buildInteractiveDockingHTML('ATOM 1', 'ATOM 2', 'pdbqt', { center: [0, 0, 0], size: [20, 20, 20] });
  assert.ok(html.includes('viewer.getView()') && html.includes('viewer.setView(savedView)'));
  assert.ok(html.includes('viewer.addBox('));
  assert.ok(html.includes('DRAG LIGAND (CAMERA LOCKED)'));
  assert.ok(html.includes('screenDeltaToWorld'));
  assert.ok(html.includes('window.ReactNativeWebView.postMessage'));
  assert.ok(html.includes('window.parent.postMessage'));
  assert.ok(!html.includes('computeProximity'));
});

await test('6. App.tsx DockingTab integrates Prepare, Drag-and-Score, Local Optimize Accept/Reject, Auto-Dock + Cancel, and removes old proximity preview', async () => {
  assert.ok(appSrc.includes('Prepare Receptor &amp; Ligand') || appSrc.includes('Prepare Receptor & Ligand'));
  assert.ok(appSrc.includes('🎥 Camera Orbit') && appSrc.includes('✋ Drag Ligand'));
  assert.ok(appSrc.includes('⚡ Local Optimize Pose'));
  assert.ok(appSrc.includes('✓ Accept Optimized') && appSrc.includes('✕ Keep Manual'));
  assert.ok(appSrc.includes('🚀 Run Automatic Docking'));
  assert.ok(appSrc.includes('INTERACTION ANALYSIS (SEPARATE FROM VINA SCORE)'));
  assert.ok(!appSrc.includes('function buildDockingHTML('));
  assert.ok(!appSrc.includes('computeProximity'));
});

await test('7. Phase 5G: DockingTab clears stale scores on pose load/error, syncs basePoseRef, and provides Retry Score action', async () => {
  assert.ok(appSrc.includes('const basePoseRef = useRef<string | null>(null);'));
  assert.ok(appSrc.includes('const [isScoreStale, setIsScoreStale] = useState(false);'));
  assert.ok(appSrc.includes('setScoreResp(null);\n          setIsScoreStale(true);\n          setScoreStatus(\'error\');') || appSrc.includes('setScoreResp(null);\r\n          setIsScoreStale(true);\r\n          setScoreStatus(\'error\');'));
  assert.ok(appSrc.includes('{scoreResp && scoreStatus === \'ready\' && !isScoreStale && ('));
  assert.ok(appSrc.includes('↻ Retry Score'));
});

await test('8. Phase 6B: DockingTab prevents overlapping polls, surfaces polling errors with Resume button, and supports optional multi-chain selection', async () => {
  assert.ok(appSrc.includes('const pollInFlightRef = useRef(false);'));
  assert.ok(appSrc.includes('POLL PAUSED'));
  assert.ok(appSrc.includes('↻ Resume Status Check'));
  assert.ok(appSrc.includes('RECEPTOR CHAINS (OPTIONAL · DEFAULT: ALL)'));
  assert.ok(appSrc.includes('chains: selectedChains.length > 0 ? selectedChains : null'));
});

await test('9. Phase 6C-1: inspectProteinPdbForDocking detects chains, HETATM ligands, metals, cofactors, and ignores waters/model-2', async () => {
  const samplePdb = [
    'ATOM      1  CA  ALA A   1      10.000  10.000  10.000  1.00 20.00           C',
    'ATOM      2  CA  GLY B   1      20.000  20.000  20.000  1.00 20.00           C',
    'HETATM    3  C1  BEN A 300       1.000   2.000   3.000  1.00 10.00           C',
    'HETATM    4  C2  BEN A 300       2.000   3.000   4.000  1.00 10.00           C',
    'HETATM    5  C3  BEN A 300       3.000   4.000   5.000  1.00 10.00           C',
    'HETATM    6  CA  CA  A 480       5.000   5.000   5.000  1.00 10.00          CA',
    'HETATM    7  PA  NAP B 500       8.000   8.000   8.000  1.00 10.00           P',
    'HETATM    8  PB  NAP B 500       9.000   8.000   8.000  1.00 10.00           P',
    'HETATM    9  O1  NAP B 500      10.000   8.000   8.000  1.00 10.00           O',
    'HETATM   10  O   HOH A 600       0.000   0.000   0.000  1.00 10.00           O',
    'ENDMDL',
    'ATOM     11  CA  ALA C   1      30.000  30.000  30.000  1.00 20.00           C',
  ].join('\n');
  const info = inspectProteinPdbForDocking(samplePdb);
  assert.equal(JSON.stringify(info.chains), JSON.stringify(['A', 'B']));
  assert.equal(info.detectedMetals[0], 'A:CA480');
  assert.equal(info.detectedCofactors[0], 'B:NAP500');
  assert.equal(info.waterCount, 1);
  const ben = info.detectedLigands.find(l => l.resname === 'BEN');
  assert.ok(ben && ben.chain_id === 'A' && ben.atom_count === 3);
  assert.equal(JSON.stringify(ben.centroid), JSON.stringify([2, 3, 4]));
});

await test('10. Phase 6C-1/6C-2: Adaptive debounce scales with latency and DockingTab exposes rectangular box + volume warning + ligand chips', async () => {
  const scorer = new DebouncedPoseScorer(220, 650);
  assert.equal(scorer.getEffectiveDebounceMs(), 220);
  await new Promise(resolve => {
    scorer.schedule(
      seq => ({ session_id: 's1', pose_seq: seq, transform: { translation: [0, 0, 0] } }),
      async req => ({ pose_seq: req.pose_seq, latency_ms: 500, vina_score: { total_kcal_mol: -5.0 } }),
      { onScoringStart: () => {}, onScored: () => resolve(), onError: e => { throw e; } },
      true
    );
  });
  assert.equal(scorer.getEffectiveDebounceMs(), 550);
  assert.ok(appSrc.includes('RECTANGULAR BOX SIZE (5–40 Å PER AXIS)'));
  assert.ok(appSrc.includes('Exceeds Vina 27,000 Å³ guideline'));
  assert.ok(appSrc.includes('DETECTED CO-CRYSTALLIZED LIGANDS (TAP TO SELECT)'));
  assert.ok(appSrc.includes('belongs to an excluded chain'));
});

await test('11. Phase 6C-3: DockingTab exposes opt-in Heuristic pH toggle, disables it for PDBQT, and displays protonation summary', async () => {
  assert.ok(appSrc.includes('Preserve Input (Default)'));
  assert.ok(appSrc.includes('Heuristic pH (Open Babel)'));
  assert.ok(appSrc.includes('protonation_mode: ligProtMode'));
  assert.ok(appSrc.includes('disabled for raw PDBQT files'));
  assert.ok(appSrc.includes('ligand_protonation_applied'));
  assert.ok(appSrc.includes('ligand_input_formal_charge'));
});

await test('12. Phase 6C-4 Stage 2: Supported/unsupported cofactor detection, conditional Retain checkbox (default false), and Preparation Summary readout', async () => {
  const cofPdb = [
    'ATOM      1  CA  ALA A   1      10.000  10.000  10.000  1.00 20.00           C',
    'HETATM    2  PA  NAP A 164       8.000   8.000   8.000  1.00 10.00           P',
    'HETATM    3  PB  NAP A 164       9.000   8.000   8.000  1.00 10.00           P',
    'HETATM    4  O1  NAP A 164      10.000   8.000   8.000  1.00 10.00           O',
    'HETATM    5  FE  HEM A 200       5.000   5.000   5.000  1.00 10.00          FE',
    'HETATM    6  NA  HEM A 200       6.000   5.000   5.000  1.00 10.00           N',
    'HETATM    7  NB  HEM A 200       4.000   5.000   5.000  1.00 10.00           N',
  ].join('\n');
  const info = inspectProteinPdbForDocking(cofPdb);
  assert.equal(JSON.stringify(info.detectedSupportedCofactors), JSON.stringify(['A:NAP164']));
  assert.equal(JSON.stringify(info.detectedUnsupportedCofactors), JSON.stringify(['A:HEM200']));
  assert.ok(appSrc.includes('const [retainCuratedCofactors, setRetainCuratedCofactors] = useState(false);'));
  assert.ok(appSrc.includes('Retain supported cofactors'));
  assert.ok(appSrc.includes('retain_curated_cofactors: retainCuratedCofactors'));
  assert.ok(appSrc.includes('Retained cofactors:'));
  assert.ok(appSrc.includes('Removed cofactors:'));
  assert.ok(appSrc.includes('cofactor_template_version'));
  assert.ok(appSrc.includes('treated as rigid receptor atoms by AutoDock Vina'));
  assert.ok(appSrc.includes('Detected unsupported cofactor(s):'));
});

const passed = results.filter(r => r.pass).length;
console.log(`\nPhase 5F/5G/6B/6C Frontend Docking Validation Summary: ${passed}/${results.length} PASSED`);
if (passed !== results.length) process.exit(1);
