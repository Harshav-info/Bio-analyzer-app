import { supabase } from '../lib/supabase';

export interface MutateStructureRequest {
  pdb_text: string;
  chain_id: string;
  residue_number: number;
  insertion_code: string;
  expected_wild_type: string;
  target_amino_acid: string;
}

export interface TimelineStageEvent {
  key: string;
  label: string;
  status: string;
  started_at: string;
  completed_at: string;
  duration_ms: number;
  detail: string;
}

export interface StructuralAnimationFrame {
  index: number;
  label: string;
  stage: 'wild_type' | 'mutant_initial' | 'mutant_relaxation' | 'mutant_final' | string;
  residue_name: string;
  iteration: number;
  local_clashes: number;
  description: string;
  pdb_text: string;
}

export interface MutateStructureResponse {
  status: string;
  mutation_id: string;
  requested_mutation: string;
  chain_id: string;
  residue_number: number;
  insertion_code: string;
  wild_type_residue: string;
  mutant_residue: string;
  expected_sidechain_present: boolean;
  mutant_residue_heavy_atoms: string[];
  wild_type_pdb: string;
  mutant_pdb: string;
  local_shell_residue_count: number;
  neighbor_counts: {
    radius_angstrom: number;
    wild_type: number;
    mutant: number;
  };
  local_backbone_rmsd_angstrom: number;
  local_heavy_atom_rmsd_angstrom: number;
  distant_backbone: {
    wild_type_rmsd_angstrom: number;
    wild_type_max_disp_angstrom: number;
    mutant_rmsd_angstrom: number;
    mutant_max_disp_angstrom: number;
  };
  clashes: {
    cutoff_angstrom: number;
    wild_type_before: number;
    wild_type_after: number;
    mutant_before: number;
    mutant_after: number;
  };
  missing_atoms_and_residues: {
    wild_type_missing_residues: number;
    wild_type_missing_atoms: number;
    mutant_missing_residues: number;
    mutant_missing_atoms: number;
  };
  protocol: {
    platform: string;
    force_field_files: string[];
    solvent_model: string;
    local_shell_radius_angstrom: number;
    restraint_force_constant_kj_mol_nm2: number;
    restrained_atom_selection: string;
    minimization_tolerance_kj_mol_nm: number;
    minimization_max_iterations: number;
  };
  runtime_seconds: number;
  disclaimer: string;
  timeline_events?: TimelineStageEvent[];
  animation_frames?: StructuralAnimationFrame[];
  animation_protocol_note?: string;
}

export type MutationApiErrorKind =
  | 'config'
  | 'auth'
  | 'validation'
  | 'timeout'
  | 'unavailable'
  | 'server'
  | 'cancelled';

export class MutationApiError extends Error {
  readonly kind: MutationApiErrorKind;
  readonly status?: number;

  constructor(kind: MutationApiErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'MutationApiError';
    this.kind = kind;
    this.status = status;
  }
}

export const MUTATION_REQUEST_TIMEOUT_MS = 120_000;

export function getMutationApiBaseUrl(rawUrl?: string): string {
  const configured = (rawUrl ?? process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');
  if (!configured) {
    throw new MutationApiError(
      'config',
      'Structural mutation modelling is temporarily unavailable (EXPO_PUBLIC_API_URL is not configured).'
    );
  }
  if (!/^https?:\/\//i.test(configured)) {
    throw new MutationApiError(
      'config',
      'Invalid EXPO_PUBLIC_API_URL configuration. Expected an http:// or https:// base URL.'
    );
  }
  return configured;
}

export function validateMutationRequestPayload(payload: MutateStructureRequest): void {
  if (!payload.pdb_text || !payload.pdb_text.trim()) {
    throw new MutationApiError('validation', 'Upload a valid PDB file before running mutation modelling.');
  }
  if (!payload.chain_id || !payload.chain_id.trim()) {
    throw new MutationApiError('validation', 'Select a valid protein chain before submitting.');
  }
  if (!Number.isInteger(payload.residue_number)) {
    throw new MutationApiError('validation', 'Select a valid residue number before submitting.');
  }
  const wt = (payload.expected_wild_type || '').trim().toUpperCase();
  const tgt = (payload.target_amino_acid || '').trim().toUpperCase();
  if (wt.length !== 3 || tgt.length !== 3) {
    throw new MutationApiError('validation', 'Wild-type and target amino acids must be 3-letter codes.');
  }
  if (wt === tgt) {
    throw new MutationApiError('validation', 'Target amino acid must differ from the wild-type residue.');
  }
}

export function mapHttpError(status: number, detail?: string): MutationApiError {
  const msg = typeof detail === 'string' && detail.trim() ? detail.trim() : '';
  if (status === 401) {
    return new MutationApiError(
      'auth',
      'Your session is missing or expired. Please sign in again to run structural mutation modelling.',
      401
    );
  }
  if (status === 400 || status === 422) {
    return new MutationApiError('validation', msg || 'Invalid PDB or mutation parameters.', status);
  }
  if (status === 413) {
    return new MutationApiError('validation', msg || 'PDB file exceeds the maximum allowed upload size.', 413);
  }
  if (status === 429) {
    return new MutationApiError('unavailable', 'Too many requests. Please wait a moment before trying again.', 429);
  }
  if (status === 503) {
    return new MutationApiError(
      'unavailable',
      'Structural mutation modelling service is temporarily unavailable. Please try again later.',
      503
    );
  }
  return new MutationApiError(
    'server',
    msg || 'The modelling server encountered an error while processing this structure.',
    status
  );
}

export function parseMutationResponse(raw: unknown): MutateStructureResponse {
  if (!raw || typeof raw !== 'object') {
    throw new MutationApiError('server', 'Unexpected empty response from the mutation backend.');
  }
  const d = raw as Partial<MutateStructureResponse>;
  if (
    d.status !== 'completed' ||
    typeof d.mutation_id !== 'string' ||
    typeof d.wild_type_pdb !== 'string' ||
    !d.wild_type_pdb.includes('ATOM') ||
    typeof d.mutant_pdb !== 'string' ||
    !d.mutant_pdb.includes('ATOM') ||
    !d.neighbor_counts ||
    !d.distant_backbone ||
    !d.clashes ||
    !d.missing_atoms_and_residues ||
    !d.protocol
  ) {
    throw new MutationApiError('server', 'Incomplete or invalid mutation response received from backend.');
  }
  return d as MutateStructureResponse;
}

async function getAccessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (!error && data.session?.access_token) {
    return data.session.access_token;
  }
  // Attempt a single silent session refresh before asking the user to sign in again
  const refreshed = await supabase.auth.refreshSession();
  if (!refreshed.error && refreshed.data.session?.access_token) {
    return refreshed.data.session.access_token;
  }
  throw new MutationApiError(
    'auth',
    'Your session has expired or is unavailable. Please sign in again to run structural mutation modelling.',
    401
  );
}

export async function requestStructuralMutation(
  payload: MutateStructureRequest,
  options?: {
    signal?: AbortSignal;
    timeoutMs?: number;
    baseUrl?: string;
    fetchImpl?: typeof fetch;
    tokenProvider?: () => Promise<string>;
  }
): Promise<MutateStructureResponse> {
  validateMutationRequestPayload(payload);
  const baseUrl = getMutationApiBaseUrl(options?.baseUrl);
  const token = await (options?.tokenProvider ?? getAccessToken)();
  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? MUTATION_REQUEST_TIMEOUT_MS;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      throw new MutationApiError('cancelled', 'Mutation request was cancelled.');
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetchFn(`${baseUrl}/api/v1/structures/mutate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        pdb_text: payload.pdb_text,
        chain_id: payload.chain_id.trim(),
        residue_number: payload.residue_number,
        insertion_code: (payload.insertion_code || '').trim(),
        expected_wild_type: payload.expected_wild_type.trim().toUpperCase(),
        target_amino_acid: payload.target_amino_acid.trim().toUpperCase(),
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      let detail: string | undefined;
      try {
        const errBody = await res.json();
        if (typeof errBody?.detail === 'string') detail = errBody.detail;
      } catch {
        // ignore non-JSON error bodies
      }
      throw mapHttpError(res.status, detail);
    }

    const data = await res.json();
    return parseMutationResponse(data);
  } catch (err) {
    if (err instanceof MutationApiError) throw err;
    if (timedOut) {
      throw new MutationApiError(
        'timeout',
        `Structural mutation modelling timed out after ${Math.round(timeoutMs / 1000)}s. Larger proteins may exceed CPU prototype limits.`
      );
    }
    if (options?.signal?.aborted) {
      throw new MutationApiError('cancelled', 'Mutation request was cancelled.');
    }
    throw new MutationApiError(
      'unavailable',
      'Structural mutation modelling is temporarily unavailable. Check that the FastAPI backend is running and reachable.'
    );
  } finally {
    clearTimeout(timer);
    if (options?.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}
