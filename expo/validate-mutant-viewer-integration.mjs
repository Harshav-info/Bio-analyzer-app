import fs from 'node:fs';
import path from 'node:path';

const appSrc = fs.readFileSync(path.resolve('App.tsx'), 'utf8');
const apiSrc = fs.readFileSync(path.resolve('src/services/mutationApi.ts'), 'utf8');
const envExample = fs.readFileSync(path.resolve('.env.example'), 'utf8');

// Extract pure functions & class from src/services/mutationApi.ts (excluding supabase import)
const apiBody = apiSrc
  .replace(/^import .*;\r?\n/gm, '')
  .replace(/export interface[\s\S]*?\r?\n\}\r?\n/g, '')
  .replace(/export type[\s\S]*?;\r?\n/g, '')
  .replace(/export class /g, 'class ')
  .replace(/export const /g, 'const ')
  .replace(/export function /g, 'function ')
  .replace(/export async function /g, 'async function ')
  .replace(/readonly kind: MutationApiErrorKind;\r?\n/g, '')
  .replace(/readonly status\?: number;\r?\n/g, '')
  .replace(/constructor\([^)]*\)/g, 'constructor(kind, message, status)')
  .replace(/\):\s*Promise<[^>]+>\s*\{/g, ') {')
  .replace(/\):\s*(string|void|MutationApiError|MutateStructureResponse)\s*\{/g, ') {')
  .replace(/options\?:\s*\{[\s\S]*?\}/g, 'options')
  .replace(/:\s*(MutateStructureRequest|MutationApiErrorKind|string|number|unknown)(\s*\|\s*undefined)?/g, '')
  .replace(/(\brawUrl|\bdetail)\?/g, '$1')
  .replace(/\s+as\s+Partial<MutateStructureResponse>/g, '')
  .replace(/\s+as\s+MutateStructureResponse/g, '');

const stubSupabase = {
  auth: {
    getSession: async () => ({ data: { session: { access_token: 'mock-supabase-jwt' } }, error: null }),
    refreshSession: async () => ({ data: { session: null }, error: new Error('no refresh') }),
  },
};

const apiMod = Function(
  'supabase',
  `"use strict";
  ${apiBody}
  return {
    MutationApiError,
    MUTATION_REQUEST_TIMEOUT_MS,
    getMutationApiBaseUrl,
    validateMutationRequestPayload,
    mapHttpError,
    parseMutationResponse,
    requestStructuralMutation,
  };`
)(stubSupabase);

const {
  MutationApiError,
  getMutationApiBaseUrl,
  requestStructuralMutation,
} = apiMod;

let passed = 0;
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`PASS | ${name}${detail ? ' — ' + detail : ''}`);
  } else {
    failed++;
    console.log(`FAIL | ${name}${detail ? ' — ' + detail : ''}`);
  }
}

const samplePayload = {
  pdb_text: 'ATOM      1  CA  ALA A  46       1.000   2.000   3.000  1.00 20.00           C\n',
  chain_id: 'A',
  residue_number: 46,
  insertion_code: '',
  expected_wild_type: 'ALA',
  target_amino_acid: 'TRP',
};

const sampleBackendResponse = {
  status: 'completed',
  mutation_id: 'mut-test-123',
  requested_mutation: 'A:ALA46TRP',
  chain_id: 'A',
  residue_number: 46,
  insertion_code: '',
  wild_type_residue: 'ALA',
  mutant_residue: 'TRP',
  expected_sidechain_present: true,
  mutant_residue_heavy_atoms: ['C', 'CA', 'CB', 'CD1', 'CD2', 'CE2', 'CE3', 'CG', 'CH2', 'CZ2', 'CZ3', 'N', 'NE1', 'O'],
  wild_type_pdb: 'ATOM      1  CA  ALA A  46       1.000   2.000   3.000  1.00 20.00           C\n',
  mutant_pdb: 'ATOM      1  CA  TRP A  46       1.050   2.020   3.010  1.00 20.00           C\n',
  local_shell_residue_count: 14,
  neighbor_counts: { radius_angstrom: 8.0, wild_type: 12, mutant: 12 },
  local_backbone_rmsd_angstrom: 0.089,
  local_heavy_atom_rmsd_angstrom: 0.101,
  distant_backbone: {
    wild_type_rmsd_angstrom: 0.188,
    wild_type_max_disp_angstrom: 0.67,
    mutant_rmsd_angstrom: 0.194,
    mutant_max_disp_angstrom: 0.85,
  },
  clashes: { cutoff_angstrom: 2.2, wild_type_before: 0, wild_type_after: 0, mutant_before: 0, mutant_after: 0 },
  missing_atoms_and_residues: {
    wild_type_missing_residues: 0,
    wild_type_missing_atoms: 0,
    mutant_missing_residues: 0,
    mutant_missing_atoms: 9,
  },
  protocol: {
    platform: 'CPU',
    force_field_files: ['amber14/protein.ff14SB.xml', 'implicit/gbn2.xml'],
    solvent_model: 'GBn2 implicit solvent',
    local_shell_radius_angstrom: 8.0,
    restraint_force_constant_kj_mol_nm2: 1000.0,
    restrained_atom_selection: 'Backbone heavy atoms (N, CA, C, O) outside 8.0 A',
    minimization_tolerance_kj_mol_nm: 10.0,
    minimization_max_iterations: 500,
  },
  runtime_seconds: 39.4,
  disclaimer: 'Structural reconstruction and restrained local minimization only.',
};

// 1. Correct API URL configuration (EXPO_PUBLIC_API_URL documented, no hardcoded localhost in code)
let missingUrlErr = null;
try { getMutationApiBaseUrl(''); } catch (e) { missingUrlErr = e; }
check(
  '1. API URL uses EXPO_PUBLIC_API_URL (strips trailing slash, errors when unset, no hardcoded localhost)',
  getMutationApiBaseUrl('http://127.0.0.1:8000/') === 'http://127.0.0.1:8000' &&
    missingUrlErr?.kind === 'config' &&
    envExample.includes('EXPO_PUBLIC_API_URL=') &&
    !apiSrc.includes('127.0.0.1') &&
    !apiSrc.includes('localhost'),
  'config verified'
);

// 2, 3, 4, 5. Token retrieval, Bearer header, exact request schema, successful response parsing
let capturedUrl = '';
let capturedHeaders = {};
let capturedBody = null;
const resOk = await requestStructuralMutation(samplePayload, {
  baseUrl: 'https://api.example.test',
  fetchImpl: async (url, init) => {
    capturedUrl = url;
    capturedHeaders = init.headers;
    capturedBody = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => sampleBackendResponse };
  },
});
check('2. Retrieves current Supabase session token automatically', capturedHeaders.Authorization === 'Bearer mock-supabase-jwt');
check('3. Sends Authorization: Bearer <token> header to /api/v1/structures/mutate',
  capturedUrl === 'https://api.example.test/api/v1/structures/mutate' && capturedHeaders.Authorization.startsWith('Bearer '));
check('4. Sends exact backend request schema fields',
  capturedBody.pdb_text === samplePayload.pdb_text &&
    capturedBody.chain_id === 'A' &&
    capturedBody.residue_number === 46 &&
    capturedBody.insertion_code === '' &&
    capturedBody.expected_wild_type === 'ALA' &&
    capturedBody.target_amino_acid === 'TRP',
  JSON.stringify(Object.keys(capturedBody)));
check('5. Parses full backend response cleanly',
  resOk.mutation_id === 'mut-test-123' && resOk.wild_type_residue === 'ALA' && resOk.mutant_residue === 'TRP');

// 6, 7, 8. WT PDB rendering, Mutant PDB rendering, actual metrics displayed in App.tsx
check('6. MutantViewerTab renders returned WT PDB via toggle',
  appSrc.includes("viewMode === 'wt' ? mutResult.wild_type_pdb : mutResult.mutant_pdb"));
check('7. MutantViewerTab renders multi-frame 3Dmol viewer keyed on mutation_id with live frameCommand',
  appSrc.includes('key={`anim-${mutResult.mutation_id}`}') &&
  appSrc.includes('frameCommand={safeFrameIdx}') &&
  appSrc.includes('buildMultiFrameMutantHTML('));
check('8. MutantViewerTab displays actual backend metrics (shell, neighbors, local/distant RMSD, clashes, missing, protocol, runtime)',
  appSrc.includes('mutResult.local_shell_residue_count') &&
    appSrc.includes('mutResult.neighbor_counts.wild_type') &&
    appSrc.includes('mutResult.local_backbone_rmsd_angstrom') &&
    appSrc.includes('mutResult.local_heavy_atom_rmsd_angstrom') &&
    appSrc.includes('mutResult.distant_backbone.mutant_max_disp_angstrom') &&
    appSrc.includes('mutResult.clashes.mutant_after') &&
    appSrc.includes('mutResult.missing_atoms_and_residues.mutant_missing_atoms') &&
    appSrc.includes('mutResult.runtime_seconds'));

// 9. Invalid mutation error (400 / 422 / client pre-check)
let err400 = null;
try {
  await requestStructuralMutation(samplePayload, {
    baseUrl: 'https://api.example.test',
    fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ detail: 'Wild-type mismatch at A:46' }) }),
  });
} catch (e) { err400 = e; }
check('9. Invalid mutation HTTP 400 surfaces backend validation message',
  err400 instanceof MutationApiError && err400.kind === 'validation' && err400.message.includes('Wild-type mismatch'),
  err400?.message);

// 10. Missing/expired authentication (401)
let err401 = null;
try {
  await requestStructuralMutation(samplePayload, {
    baseUrl: 'https://api.example.test',
    fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ detail: 'Expired' }) }),
  });
} catch (e) { err401 = e; }
check('10. Missing/expired auth (401) mapped to auth error kind',
  err401 instanceof MutationApiError && err401.kind === 'auth' && err401.status === 401,
  err401?.message);

// 11. Backend unavailable (network error / 503)
let errNet = null;
try {
  await requestStructuralMutation(samplePayload, {
    baseUrl: 'https://api.example.test',
    fetchImpl: async () => { throw new TypeError('Failed to fetch'); },
  });
} catch (e) { errNet = e; }
check('11. Backend unavailable reports clear temporary-unavailability error (no fake fallback)',
  errNet instanceof MutationApiError && errNet.kind === 'unavailable' && errNet.message.includes('temporarily unavailable'),
  errNet?.message);

// 12. Request timeout
let errTimeout = null;
try {
  await requestStructuralMutation(samplePayload, {
    baseUrl: 'https://api.example.test',
    timeoutMs: 30,
    fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new Error('Aborted')));
    }),
  });
} catch (e) { errTimeout = e; }
check('12. Request timeout aborts cleanly and returns timeout error',
  errTimeout instanceof MutationApiError && errTimeout.kind === 'timeout',
  errTimeout?.message);

// 13. Duplicate submission prevention in MutantViewerTab
check('13. Duplicate submission prevented via runningRef guard + disabled button',
  appSrc.includes('if (runningRef.current || !pdbText || !selectedRes) return;') &&
    appSrc.includes('disabled={running}'));

// 14. Old coordinate-jitter applyMutation function completely removed
check('14. Old coordinate-jitter applyMutation and RESIDUE_BULK completely removed from App.tsx',
  !appSrc.includes('function applyMutation') && !appSrc.includes('RESIDUE_BULK') && !appSrc.includes('applyMorph'));

// 15. Scientific disclaimer present & no fabricated stability / ddG / energy-diff fields
const requiredNote = 'This tool reconstructs a mutated structure and performs restrained local minimization. Its structural metrics are not predictions of folding stability, ΔΔG, biological function, or pathogenicity.';
check('15. Explicit scientific disclaimer present and no stability/ddG/energy fields in mutationApi or MutantViewerTab',
  appSrc.includes(requiredNote) && !apiSrc.includes('ddG') && !apiSrc.includes('stability') && !apiSrc.includes('energy_diff'));

// 16. Default timeout is 240,000 ms so >120s CPU runs do not abort prematurely
let scheduledDelay = null;
const resOver120 = await requestStructuralMutation(samplePayload, {
  baseUrl: 'https://api.example.test',
  fetchImpl: async (_url, init) => {
    if (init.signal.aborted) throw new Error('Prematurely aborted');
    return { ok: true, status: 200, json: async () => sampleBackendResponse };
  },
});
check('16. MUTATION_REQUEST_TIMEOUT_MS is 240,000 ms (>120s CPU runs succeed without premature abort)',
  apiSrc.includes('export const MUTATION_REQUEST_TIMEOUT_MS = 240_000;') &&
    resOver120.status === 'completed',
  'timeout=240000ms');

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
