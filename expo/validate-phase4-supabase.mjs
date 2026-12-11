/**
 * Live Supabase Phase 4 Validation Suite:
 * Tests persistent mutation_history, private Storage (mutation-structures),
 * rollback/orphan cleanup, missing-file handling, legacy records, refresh/re-login,
 * and User A vs User B Row Level Security against the actual Supabase project.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { createClient } from '@supabase/supabase-js';

const ROOT = process.cwd();

function loadEnvFile() {
  const envPath = path.join(ROOT, '.env');
  const map = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx > 0 && !line.trim().startsWith('#')) {
      map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }
  return map;
}

const envMap = loadEnvFile();
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || envMap.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || envMap.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const USER_A_EMAIL = process.env.TEST_USER_A_EMAIL;
const USER_A_PASSWORD = process.env.TEST_USER_A_PASSWORD;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error('Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY');
}
if (!USER_A_EMAIL || !USER_A_PASSWORD) {
  throw new Error('Provide TEST_USER_A_EMAIL and TEST_USER_A_PASSWORD via environment variables.');
}

function makeFreshClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function loadTsModule(relPath, mocks = {}) {
  const fullPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;

  const mod = { exports: {} };
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: (spec) => {
      if (spec in mocks) return mocks[spec];
      throw new Error(`Unexpected require: ${spec}`);
    },
    globalThis,
    crypto: globalThis.crypto,
    TextEncoder,
    Blob,
    Uint8Array,
    Promise,
    JSON,
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    Error,
    Date,
    console,
  };
  vm.runInNewContext(transpiled, sandbox, { filename: fullPath });
  return mod.exports;
}

const defaultClient = makeFreshClient();
const persistMod = loadTsModule('src/services/mutationPersistence.ts', {
  '../lib/supabase': { supabase: defaultClient },
});
const animMod = loadTsModule('src/services/mutationAnimation.ts', {});

const {
  MUTATION_STORAGE_BUCKET,
  saveCompletedMutationToSupabase,
  saveUnsuccessfulMutationToSupabase,
  fetchMutationHistoryPage,
  loadSavedMutationResult,
  deleteSavedMutationRecord,
  generateUuidV4,
} = persistMod;

const { buildStructuralAnimationSequence } = animMod;

const WT_PDB = [
  'ATOM      1  N   ALA A  46       1.000   2.000   3.000  1.00 10.00           N',
  'ATOM      2  CA  ALA A  46       2.000   2.000   3.000  1.00 10.00           C',
  'END',
].join('\n');

const MUT_PDB = [
  'ATOM      1  N   TRP A  46       1.000   2.000   3.000  1.00 10.00           N',
  'ATOM      2  CA  TRP A  46       2.040   2.010   3.015  1.00 10.00           C',
  'END',
].join('\n');

function makeMockMutationResponse(id, withFrames = true) {
  return {
    status: 'completed',
    mutation_id: id,
    requested_mutation: 'A:ALA46TRP',
    chain_id: 'A',
    residue_number: 46,
    insertion_code: '',
    wild_type_residue: 'ALA',
    mutant_residue: 'TRP',
    expected_sidechain_present: true,
    mutant_residue_heavy_atoms: ['C', 'CA', 'CB', 'CD1', 'CD2', 'CE2', 'CE3', 'CG', 'CH2', 'CZ2', 'CZ3', 'N', 'NE1', 'O'],
    wild_type_pdb: WT_PDB,
    mutant_pdb: MUT_PDB,
    local_shell_residue_count: 14,
    neighbor_counts: { radius_angstrom: 8.0, wild_type: 13, mutant: 14 },
    local_backbone_rmsd_angstrom: 0.088,
    local_heavy_atom_rmsd_angstrom: 0.211,
    distant_backbone: {
      wild_type_rmsd_angstrom: 0.012,
      wild_type_max_disp_angstrom: 0.031,
      mutant_rmsd_angstrom: 0.013,
      mutant_max_disp_angstrom: 0.033,
    },
    clashes: { cutoff_angstrom: 2.0, wild_type_before: 1, wild_type_after: 0, mutant_before: 4, mutant_after: 0 },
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
      restrained_atom_selection: 'Backbone heavy atoms outside 8.0 A',
      minimization_tolerance_kj_mol_nm: 10.0,
      minimization_max_iterations: 500,
    },
    runtime_seconds: 38.4,
    disclaimer: 'Local reconstruction only.',
    timeline_events: [
      { key: 'structure_validated', label: 'Structure validated', status: 'completed', started_at: new Date().toISOString(), completed_at: new Date().toISOString(), duration_ms: 10, detail: 'OK' },
    ],
    animation_frames: withFrames
      ? [
          { index: 0, label: 'Wild-Type (ALA46)', stage: 'wild_type', residue_name: 'ALA', iteration: 0, local_clashes: 0, description: 'WT', pdb_text: WT_PDB },
          { index: 1, label: 'Mutant Placed (TRP46, pre-min)', stage: 'mutant_initial', residue_name: 'TRP', iteration: 0, local_clashes: 4, description: 'Pre-min', pdb_text: MUT_PDB },
          { index: 2, label: 'Final Minimized Mutant (TRP46)', stage: 'mutant_final', residue_name: 'TRP', iteration: 500, local_clashes: 0, description: 'Final', pdb_text: MUT_PDB },
        ]
      : [],
    animation_protocol_note: 'Genuine OpenMM restrained local minimization checkpoints; not a physical MD trajectory.',
  };
}

const results = [];
const createdRowsToClean = [];
let clientA = makeFreshClient();

async function test(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, status: 'PASS', detail: detail || '' });
    console.log(`[PASS] ${name}${detail ? ' — ' + detail : ''}`);
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: err.message });
    console.error(`[FAIL] ${name} — ${err.message}`);
  }
}

try {
  // 1. Unauthenticated anon access rejected
  await test('1. Unauthenticated anon access to public.mutation_history is blocked', async () => {
    const anonClient = makeFreshClient();
    const { data, error } = await anonClient.from('mutation_history').select('*').limit(5);
    assert.ok(error || (Array.isArray(data) && data.length === 0), 'anon must not read private mutation rows');
    return error ? `rejected (${error.code || error.message})` : '0 rows returned';
  });

  // Sign in User A
  const signInA = await clientA.auth.signInWithPassword({ email: USER_A_EMAIL, password: USER_A_PASSWORD });
  assert.ok(!signInA.error && signInA.data.session && signInA.data.user, `User A sign-in failed: ${signInA.error?.message}`);
  const userAId = signInA.data.user.id;
  const sessionA = signInA.data.session;

  let savedCompletedRow = null;

  // 2. User A saves completed mutation + uploads private Storage objects
  await test('2. User A saves completed mutation to DB & private Storage (no raw PDB in DB)', async () => {
    const id = generateUuidV4();
    const row = await saveCompletedMutationToSupabase(userAId, '1UBQ.pdb', makeMockMutationResponse(id, true), {
      client: clientA,
    });
    createdRowsToClean.push(row);
    savedCompletedRow = row;
    assert.equal(row.id, id);
    assert.equal(row.user_id, userAId);
    assert.equal(row.status, 'completed');
    assert.equal(row.structure_identifier, '1UBQ');
    assert.equal(row.frame_count, 3);
    assert.equal(row.wt_pdb_path, `${userAId}/${id}/wild_type.pdb`);
    assert.equal(row.mutant_pdb_path, `${userAId}/${id}/mutant.pdb`);
    assert.equal(row.animation_frames_path, `${userAId}/${id}/animation_frames.json`);
    assert.ok(!JSON.stringify(row).includes('ATOM      1'), 'raw PDB text must NOT be stored in PostgreSQL row');
    return `id=${id.slice(0, 8)} bucket=${row.storage_bucket}`;
  });

  // 3. Simulated page refresh preserves history
  await test('3. Simulated page refresh (fresh client with restored session) preserves history', async () => {
    const refreshedClient = makeFreshClient();
    await refreshedClient.auth.setSession({
      access_token: sessionA.access_token,
      refresh_token: sessionA.refresh_token,
    });
    const page = await fetchMutationHistoryPage(0, 10, refreshedClient);
    assert.ok(page.rows.some(r => r.id === savedCompletedRow.id), 'saved row missing after refresh');
    return `retrieved ${page.rows.length} row(s), total=${page.totalCount}`;
  });

  // 4. Logout + re-login preserves history
  await test('4. Sign out and re-login preserves User A history', async () => {
    const relogClient = makeFreshClient();
    await relogClient.auth.signOut();
    const again = await relogClient.auth.signInWithPassword({ email: USER_A_EMAIL, password: USER_A_PASSWORD });
    assert.ok(!again.error && again.data.session, `Re-login failed: ${again.error?.message}`);
    const page = await fetchMutationHistoryPage(0, 10, relogClient);
    assert.ok(page.rows.some(r => r.id === savedCompletedRow.id), 'saved row missing after logout+login');
    return `confirmed after re-login`;
  });

  // 5. Reopen saved mutation downloads private Storage files & restores 3D animation frames
  await test('5. Reopening saved mutation downloads WT/Mutant PDBs & animation frames from private Storage', async () => {
    const restored = await loadSavedMutationResult(savedCompletedRow, clientA);
    assert.equal(restored.wild_type_pdb, WT_PDB);
    assert.equal(restored.mutant_pdb, MUT_PDB);
    assert.equal(restored.animation_frames.length, 3);
    const seq = buildStructuralAnimationSequence(restored);
    assert.equal(seq.frames.length, 3);
    assert.equal(seq.hasRealIntermediates, true);
    return `restored ${seq.frames.length} frames cleanly`;
  });

  // 6. Failed and cancelled mutations saved with distinct statuses
  await test('6. Failed and cancelled runs saved with non-completed status & no Storage paths', async () => {
    const payload = { chain_id: 'A', residue_number: 46, insertion_code: '', expected_wild_type: 'ALA', target_amino_acid: 'TRP' };
    const failRow = await saveUnsuccessfulMutationToSupabase(userAId, '1UBQ.pdb', payload, 'failed', 'Backend timeout', 'timeout', [], clientA);
    const cancelRow = await saveUnsuccessfulMutationToSupabase(userAId, '1UBQ.pdb', payload, 'cancelled', 'Cancelled by user.', 'cancelled', [], clientA);
    createdRowsToClean.push(failRow, cancelRow);
    assert.equal(failRow.status, 'failed');
    assert.equal(failRow.wt_pdb_path, null);
    assert.equal(cancelRow.status, 'cancelled');
    assert.equal(cancelRow.wt_pdb_path, null);
    return `failed=${failRow.id.slice(0, 8)}, cancelled=${cancelRow.id.slice(0, 8)}`;
  });

  // 7. Partial upload / DB failure rollback prevents orphaned Storage objects
  await test('7. Simulated DB insert failure rolls back uploaded Storage objects (0 orphans)', async () => {
    const rollbackId = generateUuidV4();
    let threw = false;
    try {
      await saveCompletedMutationToSupabase(userAId, '1UBQ.pdb', makeMockMutationResponse(rollbackId, true), {
        client: clientA,
        simulateDbInsertFailure: true,
      });
    } catch {
      threw = true;
    }
    assert.equal(threw, true, 'expected simulated failure to throw');
    // Confirm 0 orphaned files remain in Storage under userAId/rollbackId
    const listed = await clientA.storage.from(MUTATION_STORAGE_BUCKET).list(`${userAId}/${rollbackId}`);
    assert.equal((listed.data ?? []).length, 0, 'orphaned Storage files were left behind after rollback');
    // Confirm 0 DB row exists
    const dbCheck = await clientA.from('mutation_history').select('id').eq('id', rollbackId);
    assert.equal((dbCheck.data ?? []).length, 0, 'inconsistent DB row found after rollback');
    return '0 orphaned files, 0 inconsistent DB rows';
  });

  // 8. Older record without animation_frames_path falls back gracefully without crashing
  await test('8. Older record without animation_frames_path reopens cleanly as 2-frame endpoint comparison', async () => {
    const legacyId = generateUuidV4();
    const legacyRow = await saveCompletedMutationToSupabase(userAId, '1UBQ.pdb', makeMockMutationResponse(legacyId, false), {
      client: clientA,
    });
    createdRowsToClean.push(legacyRow);
    assert.equal(legacyRow.animation_frames_path, null);
    const restored = await loadSavedMutationResult(legacyRow, clientA);
    const seq = buildStructuralAnimationSequence(restored);
    assert.equal(seq.frames.length, 2);
    assert.equal(seq.hasRealIntermediates, false);
    return 'graceful 2-frame fallback confirmed';
  });

  // 9. Missing Storage object produces a clear user-facing error
  await test('9. Missing Storage object is handled gracefully with clear error message', async () => {
    const missingId = generateUuidV4();
    const missingRow = await saveCompletedMutationToSupabase(userAId, '1UBQ.pdb', makeMockMutationResponse(missingId, false), {
      client: clientA,
    });
    createdRowsToClean.push(missingRow);
    // Remove mutant.pdb behind the scenes to simulate missing Storage object
    await clientA.storage.from(MUTATION_STORAGE_BUCKET).remove([missingRow.mutant_pdb_path]);
    let errMsg = '';
    try {
      await loadSavedMutationResult(missingRow, clientA);
    } catch (e) {
      errMsg = e.message;
    }
    assert.ok(errMsg.toLowerCase().includes('missing') || errMsg.toLowerCase().includes('could not be downloaded'), `unexpected error: ${errMsg}`);
    return `handled cleanly: "${errMsg}"`;
  });

  // 10. User B isolation (DB SELECT/UPDATE/DELETE + Storage download/overwrite/remove)
  await test('10. User B cannot read, update, delete User A DB rows OR download/overwrite/remove User A Storage files', async () => {
    const clientB = makeFreshClient();
    const emailB = `bioanalyzer.qa.userb.${Date.now()}@example.com`;
    const pwdB = `BioQA!${Date.now()}Aa1`;
    const signUpB = await clientB.auth.signUp({ email: emailB, password: pwdB });
    if (signUpB.error || !signUpB.data.session) {
      throw new Error(`Could not obtain live User B session (${signUpB.error?.message || 'email confirmation required'})`);
    }

    // DB SELECT: User B sees 0 of User A's rows
    const selB = await clientB.from('mutation_history').select('*').eq('id', savedCompletedRow.id);
    assert.equal((selB.data ?? []).length, 0, 'User B was able to read User A mutation row!');

    // DB UPDATE: User B cannot update User A's row
    const updB = await clientB.from('mutation_history').update({ structure_name: 'HACKED.pdb' }).eq('id', savedCompletedRow.id).select('*');
    assert.equal((updB.data ?? []).length, 0, 'User B was able to update User A mutation row!');

    // DB DELETE: User B cannot delete User A's row
    const delB = await clientB.from('mutation_history').delete().eq('id', savedCompletedRow.id).select('*');
    assert.equal((delB.data ?? []).length, 0, 'User B was able to delete User A mutation row!');

    // Storage DOWNLOAD: User B cannot download User A's WT PDB
    const dlB = await clientB.storage.from(MUTATION_STORAGE_BUCKET).download(savedCompletedRow.wt_pdb_path);
    assert.ok(dlB.error, 'User B was able to download User A private WT PDB!');

    // Storage OVERWRITE: User B cannot upload into User A's folder
    const upB = await clientB.storage.from(MUTATION_STORAGE_BUCKET).upload(
      `${userAId}/${savedCompletedRow.id}/evil.pdb`,
      new TextEncoder().encode('EVIL'),
      { contentType: 'text/plain', upsert: true }
    );
    assert.ok(upB.error, 'User B was able to upload into User A private folder!');

    // Storage REMOVE: User B cannot delete User A's private file
    const rmB = await clientB.storage.from(MUTATION_STORAGE_BUCKET).remove([savedCompletedRow.wt_pdb_path]);
    // Verify User A can still download it!
    const verifyA = await clientA.storage.from(MUTATION_STORAGE_BUCKET).download(savedCompletedRow.wt_pdb_path);
    assert.ok(!verifyA.error && verifyA.data, 'User A file was affected by User B remove attempt!');

    return `User B (${signUpB.data.user.id.slice(0, 8)}) fully blocked on DB SELECT/UPDATE/DELETE & Storage download/upload/remove (rmB=${rmB.data?.length ?? 0})`;
  });

  // 11. User A deletes all test records & cleans up Storage
  await test('11. User A deletion removes DB rows and private Storage objects cleanly', async () => {
    for (const row of createdRowsToClean) {
      await deleteSavedMutationRecord(row, clientA);
    }
    const checkDb = await clientA.from('mutation_history').select('id').in('id', createdRowsToClean.map(r => r.id));
    assert.equal((checkDb.data ?? []).length, 0, 'deleted rows still present in DB');
    const checkStorage = await clientA.storage
      .from(MUTATION_STORAGE_BUCKET)
      .list(`${userAId}/${savedCompletedRow.id}`);
    assert.equal((checkStorage.data ?? []).length, 0, 'deleted Storage objects still present in bucket');
    return `deleted ${createdRowsToClean.length} test rows & verified 0 remaining Storage objects`;
  });
} finally {
  // Best-effort cleanup if an earlier test threw
  for (const row of createdRowsToClean) {
    await deleteSavedMutationRecord(row, clientA).catch(() => {});
  }
}

const passed = results.filter(r => r.status === 'PASS').length;
console.log(`\nPhase 4 Live Supabase Validation Summary: ${passed}/${results.length} PASSED`);
if (passed !== results.length) process.exit(1);
