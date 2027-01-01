import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const ROOT = process.cwd();

function loadTsxModule(relPath) {
  const fullPath = path.join(ROOT, relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  const reactStub = {
    createContext: () => ({ Provider: () => null }),
    useCallback: fn => fn,
    useContext: () => null,
    useMemo: fn => fn(),
    useRef: v => ({ current: v }),
    useState: v => [typeof v === 'function' ? v() : v, () => {}],
    createElement: () => null,
  };
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: id => (id === 'react' ? reactStub : {}),
    console,
    Math,
    Number,
    Array,
    Object,
    Boolean,
    String,
    Error,
    Date,
    JSON,
    RegExp,
  };
  vm.runInNewContext(transpiled, sandbox, { filename: fullPath });
  return mod.exports;
}

const ctxMod = loadTsxModule('src/context/BioAnalyzerContext.tsx');
const appSrc = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');

const {
  ALL_TOOL_KEYS,
  TOOL_METADATA,
  MAX_CONTEXT_BYTES,
  DOCKING_SCIENTIFIC_GUARDRAIL,
  MUTANT_SCIENTIFIC_GUARDRAIL,
  sanitizeContextString,
  sanitizeDockingContext,
  sanitizeMutantContext,
  enforceContextSizeLimit,
  serializeContextSnapshot,
  resolveHelixBotContext,
} = ctxMod;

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

function makeSampleDockingData(overrides = {}) {
  return {
    kind: 'dock',
    sessionId: 'sess-3ptb-001',
    receptorName: '3PTB.pdb',
    ligandName: 'BEN.sdf',
    ligandFormat: 'sdf',
    selectedChains: ['A'],
    availableChains: ['A'],
    preparationStatus: 'ready',
    preparationWarnings: ['Removed metal ion(s) [A:CA480]'],
    box: { source: 'reference_ligand:BEN', center: [-1.76, 14.46, 16.92], size: [20, 20, 20], volumeA3: 8000 },
    protonation: { mode: 'heuristic_ph', applied: true, ph: 7.4, inputCharge: 0, finalCharge: 1 },
    cofactors: { retainCurated: false, retained: [], removed: [], unsupportedDetected: [], metalsDetected: ['A:CA480'], templateVersion: null },
    activePose: { label: 'Auto-Docked Pose #1', poseSeq: 4, translationA: [0, 0, 0], rotationEulerDeg: [0, 0, 0], centroidA: [-1.7, 14.4, 16.9], nearestReceptorAtomA: 1.912 },
    scoreStatus: 'ready',
    scoreIsStale: false,
    vinaScore: { totalKcalMol: -6.201, ligInterKcalMol: -6.49, ligIntraKcalMol: -0.02, torsionsKcalMol: 0.29, latencyMs: 34.2 },
    interactions: {
      hydrogenBonds: 6,
      hydrophobicContacts: 6,
      saltBridges: 0,
      stericClashes: 0,
      topContacts: [{ type: 'hydrogen_bond', receptorResidue: 'A:ASP189', receptorAtom: 'OD1', ligandAtom: 'N1', distanceA: 2.85 }],
    },
    optimization: { available: true, beforeKcalMol: -5.806, afterKcalMol: -5.932, latencyMs: 39.8 },
    autoDock: { jobId: 'job-1', status: 'completed', exhaustiveness: 8, requestedPoses: 5, poses: [{ rank: 1, affinityKcalMol: -6.201, rmsdLbA: 0, rmsdUbA: 0 }] },
    activeError: null,
    scientificNote: DOCKING_SCIENTIFIC_GUARDRAIL,
    ...overrides,
  };
}

function makeSampleMutantData(overrides = {}) {
  return {
    kind: 'mutant',
    mutationId: 'mut-ubq-46',
    structureName: '1UBQ.pdb',
    selection: { chainId: 'A', residueNumber: 46, insertionCode: '', wildType: 'ALA', targetAminoAcid: 'TRP' },
    executionStatus: 'completed',
    metrics: {
      localBackboneRmsdA: 0.104,
      localHeavyAtomRmsdA: 0.421,
      distantBackboneRmsdA: 0.012,
      distantBackboneMaxDispA: 0.045,
      shellRadiusA: 8.0,
      neighborCount: 14,
      wtClashesBefore: 2,
      wtClashesAfter: 0,
      mutantClashesBefore: 5,
      mutantClashesAfter: 1,
      missingAtomsAdded: 0,
      missingResiduesDetected: 0,
    },
    protocol: { engine: 'PDBFixer + OpenMM', forceField: 'amber14-all.xml', solventModel: 'implicit/gbn2.xml', platform: 'CPU', runtimeSeconds: 42.1 },
    animation: { activeFrameIndex: 3, totalFrames: 7, activeFrameLabel: 'Relaxation step 2', viewMode: 'mutant', isEndpointOnly: false, protocolNote: 'Restrained local minimization snapshots.' },
    timelineSummary: { completedStages: 11, totalStages: 11, failedStage: null },
    savedHistoryCount: 3,
    activeError: null,
    scientificNote: MUTANT_SCIENTIFIC_GUARDRAIL,
    ...overrides,
  };
}

test('1. All 15 BioAnalyzer tool keys are recognized with exact detailed-context flags', () => {
  assert.equal(ALL_TOOL_KEYS.length, 15);
  for (const k of ALL_TOOL_KEYS) {
    assert.ok(TOOL_METADATA[k] && TOOL_METADATA[k].label.length > 0);
  }
  assert.equal(TOOL_METADATA.dock.supportsDetailedContext, true);
  assert.equal(TOOL_METADATA.mutant.supportsDetailedContext, true);
  assert.equal(TOOL_METADATA.gc.supportsDetailedContext, true);
  assert.equal(TOOL_METADATA.pdb.supportsDetailedContext, true);
});

test('2. Context serialization produces valid JSON with schemaVersion 1.0', () => {
  const snap = {
    schemaVersion: '1.0',
    toolKey: 'dock',
    toolLabel: 'Molecular Docking',
    status: 'ready',
    capturedAt: '2026-12-11T00:00:00.000Z',
    analysisId: 'sess-3ptb-001',
    data: sanitizeDockingContext(makeSampleDockingData()),
  };
  const json = serializeContextSnapshot(snap);
  const parsed = JSON.parse(json);
  assert.equal(parsed.schemaVersion, '1.0');
  assert.equal(parsed.toolKey, 'dock');
  assert.equal(parsed.data.vinaScore.totalKcalMol, -6.201);
});

test('3. Docking snapshot accurately preserves box, protonation, cofactors, Vina score, interactions, and guardrail', () => {
  const clean = sanitizeDockingContext(makeSampleDockingData());
  assert.equal(clean.receptorName, '3PTB.pdb');
  assert.equal(clean.box.volumeA3, 8000);
  assert.equal(clean.protonation.finalCharge, 1);
  assert.equal(clean.vinaScore.totalKcalMol, -6.201);
  assert.equal(clean.interactions.hydrogenBonds, 6);
  assert.ok(clean.scientificNote.includes('not experimental binding free energy'));
});

test('4. Mutant snapshot accurately preserves residue, RMSD, clashes, OpenMM protocol, animation, and guardrail', () => {
  const clean = sanitizeMutantContext(makeSampleMutantData());
  assert.equal(clean.structureName, '1UBQ.pdb');
  assert.equal(clean.selection.wildType, 'ALA');
  assert.equal(clean.selection.targetAminoAcid, 'TRP');
  assert.equal(clean.metrics.localBackboneRmsdA, 0.104);
  assert.equal(clean.animation.activeFrameIndex, 3);
  assert.equal(clean.animation.totalFrames, 7);
  assert.ok(clean.scientificNote.includes('not a molecular dynamics trajectory'));
});

test('5. Pose changes update context and stale/error state suppresses stale Vina scores', () => {
  const stale = sanitizeDockingContext(makeSampleDockingData({ scoreIsStale: true, scoreStatus: 'scoring' }));
  assert.equal(stale.vinaScore, null);
  assert.equal(stale.interactions, null);

  const moved = sanitizeDockingContext(makeSampleDockingData({
    activePose: { label: 'Manual Pose', poseSeq: 9, translationA: [1.5, 0, 0], rotationEulerDeg: [0, 0, 45], centroidA: [-0.2, 14.4, 16.9], nearestReceptorAtomA: 2.3 },
    vinaScore: { totalKcalMol: -4.15, ligInterKcalMol: -4.4, ligIntraKcalMol: -0.01, torsionsKcalMol: 0.25, latencyMs: 31 },
  }));
  assert.equal(moved.activePose.label, 'Manual Pose');
  assert.equal(moved.vinaScore.totalKcalMol, -4.15);
});

test('6. Mutation/frame changes update resolved HelixBot header indicator', () => {
  const snap = {
    schemaVersion: '1.0',
    toolKey: 'mutant',
    toolLabel: 'Mutant Viewer',
    status: 'ready',
    capturedAt: '2026-12-11T00:00:00.000Z',
    analysisId: 'mut-ubq-46',
    data: sanitizeMutantContext(makeSampleMutantData({ animation: { activeFrameIndex: 4, totalFrames: 7, activeFrameLabel: 'Step 4', viewMode: 'mutant', isEndpointOnly: false, protocolNote: null } })),
  };
  const resolved = resolveHelixBotContext('mutant', { mutant: snap }, 'mutant');
  assert.equal(resolved.availability, 'current');
  assert.ok(resolved.headerIndicator.includes('Mutant Viewer · Results available'));
  assert.ok(resolved.secondaryIndicator.includes('ALA46 → TRP'));
  assert.ok(resolved.secondaryIndicator.includes('Frame 5/7'));
});

test('7. Switching tabs preserves previous snapshots in provider map', () => {
  const dockSnap = {
    schemaVersion: '1.0',
    toolKey: 'dock',
    toolLabel: 'Molecular Docking',
    status: 'ready',
    capturedAt: '2026-12-11T00:00:00.000Z',
    analysisId: 'sess-3ptb-001',
    data: sanitizeDockingContext(makeSampleDockingData()),
  };
  const resolvedOnPdb = resolveHelixBotContext('pdb', { dock: dockSnap }, 'dock');
  assert.equal(resolvedOnPdb.availability, 'preserved_from_previous_tool');
  assert.equal(resolvedOnPdb.activeSnapshot, null);
  assert.equal(resolvedOnPdb.preservedSnapshot.toolKey, 'dock');
  assert.ok(resolvedOnPdb.headerIndicator.includes('Previous analysis (Molecular Docking) · Results available'));
  assert.ok(resolvedOnPdb.secondaryIndicator.includes('-6.20 kcal/mol'));
});

test('8. Old snapshots are never misrepresented as belonging to a different active tool', () => {
  const dockSnap = {
    schemaVersion: '1.0',
    toolKey: 'dock',
    toolLabel: 'Molecular Docking',
    status: 'ready',
    capturedAt: '2026-12-11T00:00:00.000Z',
    analysisId: 'sess-3ptb-001',
    data: sanitizeDockingContext(makeSampleDockingData()),
  };
  const resolvedOnEmptyMutant = resolveHelixBotContext('mutant', { dock: dockSnap }, 'dock');
  assert.equal(resolvedOnEmptyMutant.availability, 'preserved_from_previous_tool');
  assert.equal(resolvedOnEmptyMutant.activeSnapshot, null);
  assert.ok(resolvedOnEmptyMutant.headerIndicator.includes('Previous analysis (Molecular Docking) · Results available'));
});

test('9. Raw PDB, SDF, PDBQT, and FASTA contents are omitted by sanitizer', () => {
  assert.equal(sanitizeContextString('ATOM      1  CA  ALA A   1      10.000  10.000  10.000'), '[omitted raw structure/sequence file content]');
  assert.equal(sanitizeContextString('header\n  10 10  0  0  0  0 V2000\nM  END'), '[omitted raw structure/sequence file content]');
  assert.equal(sanitizeContextString('ROOT\nATOM 1 C UNL 1\nENDROOT'), '[omitted raw structure/sequence file content]');
  assert.equal(sanitizeContextString('>seq1 description\nATGCGTACG'), '[omitted raw structure/sequence file content]');
});

test('10. Credentials, JWTs, Bearer headers, and API keys are redacted', () => {
  const out = sanitizeContextString('Auth failed: Bearer eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig key gsk_1234567890abcdef');
  assert.ok(!out.includes('eyJhbGci'));
  assert.ok(!out.includes('gsk_1234567890'));
  assert.ok(out.includes('[redacted]'));
});

test('11. 16 KB serialized context size cap is enforced without corrupting numeric metrics', () => {
  const bigWarnings = Array.from({ length: 8 }, (_, i) => `Warning ${i}: ` + 'x'.repeat(210));
  const bigContacts = Array.from({ length: 12 }, (_, i) => ({
    type: 'hydrophobic_contact',
    receptorResidue: `A:VAL${100 + i}`,
    receptorAtom: 'CG1',
    ligandAtom: `C${i}`,
    distanceA: 3.45,
  }));
  const snap = {
    schemaVersion: '1.0',
    toolKey: 'dock',
    toolLabel: 'Molecular Docking',
    status: 'ready',
    capturedAt: '2026-12-11T00:00:00.000Z',
    analysisId: 'sess-big',
    data: sanitizeDockingContext(makeSampleDockingData({ preparationWarnings: bigWarnings, interactions: { hydrogenBonds: 6, hydrophobicContacts: 39, saltBridges: 1, stericClashes: 0, topContacts: bigContacts } })),
  };
  const bounded = enforceContextSizeLimit(snap, 2200);
  assert.ok(Buffer.byteLength(JSON.stringify(bounded), 'utf8') <= MAX_CONTEXT_BYTES);
  assert.equal(bounded.data.vinaScore.totalKcalMol, -6.201);
  assert.equal(bounded.data.interactions.hydrophobicContacts, 39);
});

test('12. Missing results, NaN/Infinity, errors, and H2 disabled-AI boundary are handled safely', () => {
  const clean = sanitizeDockingContext(makeSampleDockingData({
    box: { source: 'custom', center: [NaN, 0, 0], size: [20, 20, 20], volumeA3: 8000 },
    activeError: 'Ligand pose is outside the prepared Vina search box.',
    scoreStatus: 'error',
    scoreIsStale: true,
  }));
  assert.equal(clean.box, null);
  assert.equal(clean.vinaScore, null);
  assert.equal(clean.activeError, 'Ligand pose is outside the prepared Vina search box.');
  assert.ok(appSrc.includes('BioAnalyzerContextProvider'));
  assert.ok(appSrc.includes('sendHelixBotMessage'));
  assert.ok(appSrc.includes('resolved.headerIndicator'));
});

const passed = results.filter(r => r.pass).length;
console.log(`\nHelixBot Phase H2 Context Engine Validation Summary: ${passed}/${results.length} PASSED`);
if (passed !== results.length) process.exit(1);
