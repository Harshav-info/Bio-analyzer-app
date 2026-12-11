import { supabase } from '../lib/supabase';
import type {
  MutateStructureRequest,
  MutateStructureResponse,
  MutationApiErrorKind,
  StructuralAnimationFrame,
  TimelineStageEvent,
} from './mutationApi';

export const MUTATION_STORAGE_BUCKET = 'mutation-structures';
export const DEFAULT_HISTORY_PAGE_SIZE = 10;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface PersistedMutationMetrics {
  local_shell_residue_count: number;
  neighbor_counts: MutateStructureResponse['neighbor_counts'];
  local_backbone_rmsd_angstrom: number;
  local_heavy_atom_rmsd_angstrom: number;
  distant_backbone: MutateStructureResponse['distant_backbone'];
  clashes: MutateStructureResponse['clashes'];
  missing_atoms_and_residues: MutateStructureResponse['missing_atoms_and_residues'];
  expected_sidechain_present: boolean;
  mutant_residue_heavy_atoms: string[];
  requested_mutation: string;
  disclaimer: string;
}

export interface PersistedMutationRow {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
  structure_name: string;
  structure_identifier: string | null;
  chain_id: string;
  residue_number: number;
  insertion_code: string;
  wild_type_residue: string;
  target_amino_acid: string;
  status: 'completed' | 'failed' | 'cancelled';
  runtime_seconds: number | null;
  frame_count: number;
  metrics: PersistedMutationMetrics | null;
  protocol: MutateStructureResponse['protocol'] | null;
  animation_protocol_note: string | null;
  timeline_events: TimelineStageEvent[];
  error_kind: MutationApiErrorKind | null;
  error_message: string | null;
  storage_bucket: string;
  wt_pdb_path: string | null;
  mutant_pdb_path: string | null;
  animation_frames_path: string | null;
}

export function generateUuidV4(): string {
  const g = globalThis as unknown as { crypto?: { randomUUID?: () => string; getRandomValues?: (arr: Uint8Array) => Uint8Array } };
  if (g.crypto && typeof g.crypto.randomUUID === 'function') {
    return g.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (g.crypto && typeof g.crypto.getRandomValues === 'function') {
    g.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function ensureUuid(candidate?: string): string {
  if (candidate && UUID_RE.test(candidate)) return candidate;
  return generateUuidV4();
}

export function extractStructureIdentifier(fileName: string): string | null {
  const base = (fileName || '').trim().replace(/\.[^.]+$/, '');
  const match = base.match(/^([0-9][A-Za-z0-9]{3})(?:[^A-Za-z0-9]|$)/);
  return match ? match[1].toUpperCase() : null;
}

export function buildStoragePath(userId: string, mutationId: string, filename: string): string {
  return `${userId}/${mutationId}/${filename}`;
}

function encodeUtf8(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const arr = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) arr[i] = text.charCodeAt(i) & 0xff;
  return arr;
}

async function readStorageBlobAsText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') {
    return await blob.text();
  }
  if (typeof FileReader !== 'undefined') {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Could not read downloaded storage file.'));
      reader.readAsText(blob);
    });
  }
  throw new Error('Unsupported storage download payload.');
}

async function cleanupStoragePaths(
  bucket: string,
  paths: string[],
  client: typeof supabase = supabase
): Promise<void> {
  const validPaths = paths.filter(Boolean);
  if (validPaths.length === 0) return;
  try {
    await client.storage.from(bucket).remove(validPaths);
  } catch {
    // Best-effort cleanup so original error is preserved
  }
}

export async function saveCompletedMutationToSupabase(
  userId: string,
  structureName: string,
  response: MutateStructureResponse,
  options?: {
    client?: typeof supabase;
    simulateDbInsertFailure?: boolean;
  }
): Promise<PersistedMutationRow> {
  const client = options?.client ?? supabase;
  const mutationId = ensureUuid(response.mutation_id);
  const bucket = MUTATION_STORAGE_BUCKET;

  const wtPath = buildStoragePath(userId, mutationId, 'wild_type.pdb');
  const mutPath = buildStoragePath(userId, mutationId, 'mutant.pdb');
  const hasFrames = Array.isArray(response.animation_frames) && response.animation_frames.length > 0;
  const framesPath = hasFrames ? buildStoragePath(userId, mutationId, 'animation_frames.json') : null;

  const uploadedPaths: string[] = [];

  try {
    // 1. Upload WT PDB
    const wtUp = await client.storage.from(bucket).upload(wtPath, encodeUtf8(response.wild_type_pdb), {
      contentType: 'text/plain',
      upsert: false,
    });
    if (wtUp.error) {
      throw new Error(`Failed to upload Wild-Type PDB: ${wtUp.error.message}`);
    }
    uploadedPaths.push(wtPath);

    // 2. Upload Mutant PDB
    const mutUp = await client.storage.from(bucket).upload(mutPath, encodeUtf8(response.mutant_pdb), {
      contentType: 'text/plain',
      upsert: false,
    });
    if (mutUp.error) {
      throw new Error(`Failed to upload Mutant PDB: ${mutUp.error.message}`);
    }
    uploadedPaths.push(mutPath);

    // 3. Upload genuine OpenMM animation frames JSON (when present)
    if (framesPath && response.animation_frames) {
      const framesJson = JSON.stringify(response.animation_frames);
      const frUp = await client.storage.from(bucket).upload(framesPath, encodeUtf8(framesJson), {
        contentType: 'application/json',
        upsert: false,
      });
      if (frUp.error) {
        throw new Error(`Failed to upload animation frames: ${frUp.error.message}`);
      }
      uploadedPaths.push(framesPath);
    }

    if (options?.simulateDbInsertFailure) {
      throw new Error('Simulated database insert failure for rollback verification.');
    }

    // 4. Insert metadata & metrics row into public.mutation_history (never raw PDB text)
    const metricsPayload: PersistedMutationMetrics = {
      local_shell_residue_count: response.local_shell_residue_count,
      neighbor_counts: response.neighbor_counts,
      local_backbone_rmsd_angstrom: response.local_backbone_rmsd_angstrom,
      local_heavy_atom_rmsd_angstrom: response.local_heavy_atom_rmsd_angstrom,
      distant_backbone: response.distant_backbone,
      clashes: response.clashes,
      missing_atoms_and_residues: response.missing_atoms_and_residues,
      expected_sidechain_present: response.expected_sidechain_present,
      mutant_residue_heavy_atoms: response.mutant_residue_heavy_atoms,
      requested_mutation: response.requested_mutation,
      disclaimer: response.disclaimer,
    };

    const insertRow = {
      id: mutationId,
      user_id: userId,
      structure_name: structureName || 'Uploaded PDB',
      structure_identifier: extractStructureIdentifier(structureName),
      chain_id: response.chain_id,
      residue_number: response.residue_number,
      insertion_code: response.insertion_code || '',
      wild_type_residue: response.wild_type_residue,
      target_amino_acid: response.mutant_residue,
      status: 'completed' as const,
      runtime_seconds: response.runtime_seconds,
      frame_count: hasFrames ? response.animation_frames!.length : 2,
      metrics: metricsPayload,
      protocol: response.protocol,
      animation_protocol_note: response.animation_protocol_note || null,
      timeline_events: response.timeline_events ?? [],
      error_kind: null,
      error_message: null,
      storage_bucket: bucket,
      wt_pdb_path: wtPath,
      mutant_pdb_path: mutPath,
      animation_frames_path: framesPath,
    };

    const { data, error } = await client
      .from('mutation_history')
      .insert(insertRow)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`Failed to save mutation record: ${error?.message || 'Empty response'}`);
    }

    return data as PersistedMutationRow;
  } catch (err) {
    // Roll back any uploaded Storage objects so partial failures never leave orphans
    if (uploadedPaths.length > 0) {
      await client.storage.from(bucket).remove(uploadedPaths).catch(() => {});
    }
    throw err;
  }
}

export async function saveUnsuccessfulMutationToSupabase(
  userId: string,
  structureName: string,
  payload: Pick<
    MutateStructureRequest,
    'chain_id' | 'residue_number' | 'insertion_code' | 'expected_wild_type' | 'target_amino_acid'
  >,
  status: 'failed' | 'cancelled',
  errorMessage: string,
  errorKind?: MutationApiErrorKind,
  timelineEvents: TimelineStageEvent[] = [],
  client: typeof supabase = supabase
): Promise<PersistedMutationRow> {
  const id = generateUuidV4();
  const insertRow = {
    id,
    user_id: userId,
    structure_name: structureName || 'Uploaded PDB',
    structure_identifier: extractStructureIdentifier(structureName),
    chain_id: (payload.chain_id || '').slice(0, 2),
    residue_number: payload.residue_number,
    insertion_code: (payload.insertion_code || '').slice(0, 1),
    wild_type_residue: (payload.expected_wild_type || 'UNK').trim().toUpperCase().slice(0, 3),
    target_amino_acid: (payload.target_amino_acid || 'UNK').trim().toUpperCase().slice(0, 3),
    status,
    runtime_seconds: null,
    frame_count: 0,
    metrics: null,
    protocol: null,
    animation_protocol_note: null,
    timeline_events: timelineEvents,
    error_kind: errorKind ?? null,
    error_message: errorMessage,
    storage_bucket: MUTATION_STORAGE_BUCKET,
    wt_pdb_path: null,
    mutant_pdb_path: null,
    animation_frames_path: null,
  };

  const { data, error } = await client
    .from('mutation_history')
    .insert(insertRow)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Failed to record ${status} mutation: ${error?.message || 'Empty response'}`);
  }
  return data as PersistedMutationRow;
}

export async function fetchMutationHistoryPage(
  page: number = 0,
  pageSize: number = DEFAULT_HISTORY_PAGE_SIZE,
  client: typeof supabase = supabase
): Promise<{ rows: PersistedMutationRow[]; totalCount: number; hasMore: boolean }> {
  const from = Math.max(0, page) * pageSize;
  const to = from + pageSize - 1;

  const { data, error, count } = await client
    .from('mutation_history')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    throw new Error(`Could not load mutation history: ${error.message}`);
  }

  const rows = (data ?? []) as PersistedMutationRow[];
  const totalCount = typeof count === 'number' ? count : rows.length;
  return {
    rows,
    totalCount,
    hasMore: from + rows.length < totalCount,
  };
}

export async function loadSavedMutationResult(
  row: PersistedMutationRow,
  client: typeof supabase = supabase
): Promise<MutateStructureResponse> {
  if (row.status !== 'completed') {
    throw new Error('Only completed mutation runs have saved 3D structures to reopen.');
  }
  if (!row.wt_pdb_path || !row.mutant_pdb_path || !row.metrics || !row.protocol) {
    throw new Error('This saved mutation record is missing required structural file references.');
  }

  const bucket = row.storage_bucket || MUTATION_STORAGE_BUCKET;

  const [wtRes, mutRes] = await Promise.all([
    client.storage.from(bucket).download(row.wt_pdb_path),
    client.storage.from(bucket).download(row.mutant_pdb_path),
  ]);

  if (wtRes.error || !wtRes.data) {
    throw new Error(
      'Saved Wild-Type PDB file could not be downloaded (the file may be missing or removed from storage).'
    );
  }
  if (mutRes.error || !mutRes.data) {
    throw new Error(
      'Saved Mutant PDB file could not be downloaded (the file may be missing or removed from storage).'
    );
  }

  const [wtPdb, mutPdb] = await Promise.all([
    readStorageBlobAsText(wtRes.data),
    readStorageBlobAsText(mutRes.data),
  ]);

  if (!wtPdb.includes('ATOM') || !mutPdb.includes('ATOM')) {
    throw new Error('Downloaded structural PDB files appear empty or corrupted.');
  }

  // Optional animation_frames.json: older records without frames fall back gracefully to 2-frame endpoint comparison
  let animationFrames: StructuralAnimationFrame[] = [];
  if (row.animation_frames_path) {
    const frRes = await client.storage.from(bucket).download(row.animation_frames_path);
    if (!frRes.error && frRes.data) {
      try {
        const rawJson = await readStorageBlobAsText(frRes.data);
        const parsed = JSON.parse(rawJson);
        if (Array.isArray(parsed)) {
          animationFrames = parsed.filter(
            (f): f is StructuralAnimationFrame =>
              Boolean(f && typeof f.pdb_text === 'string' && f.pdb_text.includes('ATOM'))
          );
        }
      } catch {
        // Fall back cleanly to 2-frame endpoint comparison if frames JSON is malformed
        animationFrames = [];
      }
    }
  }

  return {
    status: 'completed',
    mutation_id: row.id,
    requested_mutation:
      row.metrics.requested_mutation ||
      `${row.chain_id}:${row.wild_type_residue}${row.residue_number}${row.insertion_code}${row.target_amino_acid}`,
    chain_id: row.chain_id,
    residue_number: row.residue_number,
    insertion_code: row.insertion_code,
    wild_type_residue: row.wild_type_residue,
    mutant_residue: row.target_amino_acid,
    expected_sidechain_present: row.metrics.expected_sidechain_present,
    mutant_residue_heavy_atoms: row.metrics.mutant_residue_heavy_atoms ?? [],
    wild_type_pdb: wtPdb,
    mutant_pdb: mutPdb,
    local_shell_residue_count: row.metrics.local_shell_residue_count,
    neighbor_counts: row.metrics.neighbor_counts,
    local_backbone_rmsd_angstrom: row.metrics.local_backbone_rmsd_angstrom,
    local_heavy_atom_rmsd_angstrom: row.metrics.local_heavy_atom_rmsd_angstrom,
    distant_backbone: row.metrics.distant_backbone,
    clashes: row.metrics.clashes,
    missing_atoms_and_residues: row.metrics.missing_atoms_and_residues,
    protocol: row.protocol,
    runtime_seconds: row.runtime_seconds ?? 0,
    disclaimer:
      row.metrics.disclaimer ||
      'Local implicit-solvent structural reconstruction and restrained minimization only. Does not compute ddG, binding affinity, or pathogenicity.',
    timeline_events: row.timeline_events ?? [],
    animation_frames: animationFrames,
    animation_protocol_note: row.animation_protocol_note ?? undefined,
  };
}

export async function deleteSavedMutationRecord(
  row: PersistedMutationRow,
  client: typeof supabase = supabase
): Promise<void> {
  const { error } = await client.from('mutation_history').delete().eq('id', row.id);
  if (error) {
    throw new Error(`Could not delete mutation record: ${error.message}`);
  }

  // Clean up any associated private Storage files (ignore already-missing files)
  const paths = [row.wt_pdb_path, row.mutant_pdb_path, row.animation_frames_path].filter(
    (p): p is string => Boolean(p)
  );
  if (paths.length > 0) {
    await cleanupStoragePaths(row.storage_bucket || MUTATION_STORAGE_BUCKET, paths, client);
  }
}
