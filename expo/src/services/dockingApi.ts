import { supabase } from '../lib/supabase';
import { getMutationApiBaseUrl } from './mutationApi';

export type LigandFormat = 'sdf' | 'mol' | 'mol2' | 'pdb' | 'pdbqt';

export interface DockingBox {
  center: [number, number, number];
  size: [number, number, number];
}

export interface ReceptorPrepOptions {
  chains?: string[] | null;
  remove_waters: boolean;
  remove_heteroatoms: boolean;
  retain_cofactors_and_metals: boolean;
  retain_curated_cofactors?: boolean;
  ph: number;
}

export type LigandProtonationMode = 'preserve_input' | 'heuristic_ph';

export interface LigandPrepOptions {
  format: LigandFormat;
  protonation_mode?: LigandProtonationMode;
  ph: number;
  generate_3d_if_2d: boolean;
}

export interface DetectedLigandInfo {
  resname: string;
  chain_id: string;
  res_seq: number;
  atom_count: number;
  centroid: [number, number, number];
}

export interface PreparationReport {
  chains_available: string[];
  chains_included: string[];
  waters_removed: number;
  heteroatoms_removed: number;
  detected_ligands: DetectedLigandInfo[];
  detected_metals: string[];
  retained_cofactors?: string[];
  removed_cofactors?: string[];
  cofactor_template_version?: string | null;
  unusual_residues: string[];
  altloc_policy: string;
  missing_residues_rebuilt: number;
  missing_residues_skipped?: number;
  missing_atoms_rebuilt: number;
  receptor_ph: number;
  receptor_atom_count: number;
  receptor_centroid?: number[];
  receptor_bounds_min?: number[];
  receptor_bounds_max?: number[];
  ligand_recentered_to_box?: boolean;
  ligand_format: string;
  ligand_atom_count: number;
  ligand_heavy_atom_count: number;
  ligand_rotatable_bonds: number;
  ligand_formal_charge: number;
  ligand_protonation_mode?: string;
  ligand_protonation_applied?: boolean;
  ligand_input_formal_charge?: number | null;
  ligand_protonation_ph?: number | null;
  ligand_3d_generated: boolean;
  warnings: string[];
  assumptions: string[];
}

export interface DockingPrepareRequest {
  protein_pdb: string;
  ligand_text: string;
  receptor_options?: Partial<ReceptorPrepOptions>;
  ligand_options?: Partial<LigandPrepOptions>;
  box?: DockingBox | null;
  reference_ligand_resname?: string | null;
  box_padding_angstrom?: number;
  use_receptor_centroid_box?: boolean;
}

export interface DockingPrepareResponse {
  status: string;
  session_id: string;
  box: DockingBox;
  box_source: string;
  preparation: PreparationReport;
  receptor_pdbqt_bytes: number;
  ligand_pdbqt_bytes: number;
  prepared_ligand_pdbqt?: string;
  disclaimer: string;
}

export interface RigidBodyTransform {
  translation: [number, number, number];
  rotation_euler_deg: [number, number, number];
}

export interface VinaEnergyBreakdown {
  total_kcal_mol: number;
  lig_inter_kcal_mol: number;
  flex_inter_kcal_mol: number;
  other_inter_kcal_mol: number;
  flex_intra_kcal_mol: number;
  lig_intra_kcal_mol: number;
  torsions_kcal_mol: number;
  lig_intra_best_pose_kcal_mol: number;
}

export interface InteractionContact {
  interaction_type: 'hydrogen_bond' | 'hydrophobic' | 'salt_bridge' | 'steric_clash';
  receptor_residue: string;
  receptor_atom: string;
  ligand_atom: string;
  distance_angstrom: number;
}

export interface InteractionSummary {
  hydrogen_bonds: number;
  hydrophobic_contacts: number;
  salt_bridges: number;
  steric_clashes: number;
  contacts: InteractionContact[];
  note: string;
}

export interface DockingScoreRequest {
  session_id: string;
  pose_seq: number;
  reject_stale?: boolean;
  transform: RigidBodyTransform;
  base_pose_pdbqt?: string | null;
  return_transformed_sdf?: boolean;
}

export interface DockingScoreResponse {
  status: string;
  session_id: string;
  pose_seq: number;
  is_stale: boolean;
  pose_mode: 'manual_raw';
  within_search_box: boolean;
  in_receptor_scoring_range?: boolean;
  nearest_receptor_atom_angstrom?: number | null;
  ligand_centroid: [number, number, number];
  vina_score: VinaEnergyBreakdown;
  interactions: InteractionSummary;
  transformed_pdbqt?: string | null;
  transformed_sdf?: string | null;
  latency_ms: number;
  warnings: string[];
  disclaimer: string;
}

export interface DockingOptimizeRequest {
  session_id: string;
  pose_seq: number;
  transform: RigidBodyTransform;
  base_pose_pdbqt?: string | null;
  max_steps?: number;
}

export interface DockingOptimizeResponse {
  status: string;
  session_id: string;
  pose_seq: number;
  pose_mode: 'locally_optimized';
  manual_before_score: VinaEnergyBreakdown;
  optimized_score: VinaEnergyBreakdown;
  optimized_interactions: InteractionSummary;
  optimized_pdbqt: string;
  optimized_sdf: string;
  optimized_centroid: [number, number, number];
  latency_ms: number;
  disclaimer: string;
}

export interface DockingRunParameters {
  exhaustiveness: number;
  n_poses: number;
  energy_range: number;
  seed: number;
  cpu_threads: number;
}

export interface DockedPose {
  rank: number;
  affinity_kcal_mol: number;
  rmsd_lb_angstrom: number;
  rmsd_ub_angstrom: number;
  pdbqt: string;
  sdf: string;
}

export interface DockingJobResponse {
  job_id: string;
  session_id?: string | null;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  created_at: string;
  completed_at?: string | null;
  runtime_seconds?: number | null;
  box?: DockingBox | null;
  box_source?: string | null;
  parameters: DockingRunParameters;
  preparation?: PreparationReport | null;
  poses: DockedPose[];
  error?: string | null;
  disclaimer: string;
}

export class DockingApiError extends Error {
  readonly status?: number;
  readonly isAuth: boolean;
  readonly isCancelled: boolean;

  constructor(message: string, opts?: { status?: number; isAuth?: boolean; isCancelled?: boolean }) {
    super(message);
    this.name = 'DockingApiError';
    this.status = opts?.status;
    this.isAuth = Boolean(opts?.isAuth);
    this.isCancelled = Boolean(opts?.isCancelled);
  }
}

export function detectLigandFormat(fileName: string): LigandFormat {
  const ext = (fileName || '').trim().toLowerCase().split('.').pop() || '';
  if (ext === 'sdf' || ext === 'mol' || ext === 'mol2' || ext === 'pdb' || ext === 'pdbqt') {
    return ext;
  }
  throw new DockingApiError(
    `Unsupported ligand file extension ".${ext || 'unknown'}". Supported formats: .sdf, .mol, .mol2, .pdb, .pdbqt.`
  );
}

async function getBearerToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (!error && data.session?.access_token) return data.session.access_token;
  const refreshed = await supabase.auth.refreshSession();
  if (!refreshed.error && refreshed.data.session?.access_token) {
    return refreshed.data.session.access_token;
  }
  throw new DockingApiError('Your session is missing or expired. Please sign in again.', {
    status: 401,
    isAuth: true,
  });
}

async function dockingFetch<T>(
  path: string,
  options: {
    method: 'GET' | 'POST';
    body?: unknown;
    signal?: AbortSignal;
    baseUrl?: string;
    fetchImpl?: typeof fetch;
    tokenProvider?: () => Promise<string>;
  }
): Promise<T> {
  const baseUrl = getMutationApiBaseUrl(options.baseUrl);
  const token = await (options.tokenProvider ?? getBearerToken)();
  const fetchFn = options.fetchImpl ?? fetch;

  try {
    const res = await fetchFn(`${baseUrl}${path}`, {
      method: options.method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });

    if (!res.ok) {
      let detail = '';
      try {
        const j = await res.json();
        if (typeof j?.detail === 'string') detail = j.detail;
      } catch {
        // ignore non-JSON error
      }
      if (res.status === 401) {
        throw new DockingApiError(
          'Your session is missing or expired. Please sign in again.',
          { status: 401, isAuth: true }
        );
      }
      throw new DockingApiError(detail || `Docking API error (HTTP ${res.status}).`, {
        status: res.status,
      });
    }

    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof DockingApiError) throw err;
    if (options.signal?.aborted) {
      throw new DockingApiError('Request cancelled.', { isCancelled: true });
    }
    throw new DockingApiError(
      'Molecular docking backend is unreachable. Check that FastAPI is running and EXPO_PUBLIC_API_URL is configured.'
    );
  }
}

export function prepareDockingSession(
  payload: DockingPrepareRequest,
  opts?: { signal?: AbortSignal; baseUrl?: string; fetchImpl?: typeof fetch; tokenProvider?: () => Promise<string> }
): Promise<DockingPrepareResponse> {
  return dockingFetch<DockingPrepareResponse>('/api/v1/docking/prepare', {
    method: 'POST',
    body: payload,
    ...opts,
  });
}

export function scoreManualPose(
  payload: DockingScoreRequest,
  opts?: { signal?: AbortSignal; baseUrl?: string; fetchImpl?: typeof fetch; tokenProvider?: () => Promise<string> }
): Promise<DockingScoreResponse> {
  return dockingFetch<DockingScoreResponse>('/api/v1/docking/score', {
    method: 'POST',
    body: payload,
    ...opts,
  });
}

export function optimizeManualPose(
  payload: DockingOptimizeRequest,
  opts?: { signal?: AbortSignal; baseUrl?: string; fetchImpl?: typeof fetch; tokenProvider?: () => Promise<string> }
): Promise<DockingOptimizeResponse> {
  return dockingFetch<DockingOptimizeResponse>('/api/v1/docking/optimize', {
    method: 'POST',
    body: payload,
    ...opts,
  });
}

export function startAutomaticDocking(
  payload: {
    session_id: string;
    box?: DockingBox | null;
    parameters: DockingRunParameters;
  },
  opts?: { signal?: AbortSignal; baseUrl?: string; fetchImpl?: typeof fetch; tokenProvider?: () => Promise<string> }
): Promise<DockingJobResponse> {
  return dockingFetch<DockingJobResponse>('/api/v1/docking/run', {
    method: 'POST',
    body: payload,
    ...opts,
  });
}

export function getDockingJob(
  jobId: string,
  opts?: { signal?: AbortSignal; baseUrl?: string; fetchImpl?: typeof fetch; tokenProvider?: () => Promise<string> }
): Promise<DockingJobResponse> {
  return dockingFetch<DockingJobResponse>(`/api/v1/docking/jobs/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    ...opts,
  });
}

export function cancelDockingJob(
  jobId: string,
  opts?: { signal?: AbortSignal; baseUrl?: string; fetchImpl?: typeof fetch; tokenProvider?: () => Promise<string> }
): Promise<DockingJobResponse> {
  return dockingFetch<DockingJobResponse>(`/api/v1/docking/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
    ...opts,
  });
}

const WATER_RESNAMES = new Set(['HOH', 'WAT', 'DOD']);
const METAL_RESNAMES = new Set([
  'CA', 'MG', 'ZN', 'FE', 'FE2', 'MN', 'CU', 'CU1', 'NA', 'K', 'CO', 'NI', 'CD', 'HG', 'PT',
]);
export const SUPPORTED_CURATED_COFACTORS = new Set(['NAD', 'NAP', 'NDP', 'FAD']);
const COMMON_COFACTOR_RESNAMES = new Set([
  'NAD', 'NAP', 'NDP', 'FAD', 'FMN', 'HEM', 'HEC', 'ATP', 'ADP', 'AMP', 'GTP', 'GDP', 'SAM', 'SAH', 'COA', 'PLP', 'TPP',
]);

export interface PdbDockingInspection {
  chains: string[];
  detectedLigands: DetectedLigandInfo[];
  detectedMetals: string[];
  detectedCofactors: string[];
  detectedSupportedCofactors: string[];
  detectedUnsupportedCofactors: string[];
  waterCount: number;
}

/**
 * First-model PDB inspector consistent with backend `_inspect_protein_pdb()` rules.
 * Detects chains, non-water/non-metal HETATM ligand candidates (>=3 atoms), metals, and common cofactors.
 */
export function inspectProteinPdbForDocking(pdbText: string): PdbDockingInspection {
  const chainSet = new Set<string>();
  const metalSet = new Set<string>();
  const cofactorSet = new Set<string>();
  const supportedCofSet = new Set<string>();
  const unsupportedCofSet = new Set<string>();
  const waterKeys = new Set<string>();
  const hetGroups = new Map<string, { resname: string; chain_id: string; res_seq: number; pts: [number, number, number][] }>();

  for (const line of pdbText.split(/\r?\n/)) {
    if (line.startsWith('ENDMDL')) break;
    if (line.startsWith('ATOM  ') && line.length >= 22) {
      chainSet.add(line.slice(21, 22).trim() || '_');
    } else if (line.startsWith('HETATM') && line.length >= 54) {
      const rname = line.slice(17, 20).trim().toUpperCase();
      const cid = line.slice(21, 22).trim() || '_';
      const resSeqStr = line.slice(22, 26).trim();
      const resSeq = parseInt(resSeqStr, 10) || 0;
      const key = `${cid}:${rname}:${resSeqStr}`;
      if (WATER_RESNAMES.has(rname)) {
        waterKeys.add(key);
        continue;
      }
      if (METAL_RESNAMES.has(rname)) {
        metalSet.add(`${cid}:${rname}${resSeqStr}`);
        continue;
      }
      if (rname === 'MSE') continue; // Polymer selenomethionine converted by PDBFixer
      if (COMMON_COFACTOR_RESNAMES.has(rname)) {
        const tag = `${cid}:${rname}${resSeqStr}`;
        cofactorSet.add(tag);
        if (SUPPORTED_CURATED_COFACTORS.has(rname)) {
          supportedCofSet.add(tag);
        } else {
          unsupportedCofSet.add(tag);
        }
      }
      const x = parseFloat(line.slice(30, 38));
      const y = parseFloat(line.slice(38, 46));
      const z = parseFloat(line.slice(46, 54));
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      let grp = hetGroups.get(key);
      if (!grp) {
        grp = { resname: rname, chain_id: cid, res_seq: resSeq, pts: [] };
        hetGroups.set(key, grp);
      }
      grp.pts.push([x, y, z]);
    }
  }

  const detectedLigands: DetectedLigandInfo[] = [];
  for (const grp of hetGroups.values()) {
    if (grp.pts.length < 3) continue;
    const n = grp.pts.length;
    const cx = grp.pts.reduce((s, p) => s + p[0], 0) / n;
    const cy = grp.pts.reduce((s, p) => s + p[1], 0) / n;
    const cz = grp.pts.reduce((s, p) => s + p[2], 0) / n;
    detectedLigands.push({
      resname: grp.resname,
      chain_id: grp.chain_id,
      res_seq: grp.res_seq,
      atom_count: n,
      centroid: [Number(cx.toFixed(3)), Number(cy.toFixed(3)), Number(cz.toFixed(3))],
    });
  }

  return {
    chains: Array.from(chainSet).sort(),
    detectedLigands,
    detectedMetals: Array.from(metalSet).sort(),
    detectedCofactors: Array.from(cofactorSet).sort(),
    detectedSupportedCofactors: Array.from(supportedCofSet).sort(),
    detectedUnsupportedCofactors: Array.from(unsupportedCofSet).sort(),
    waterCount: waterKeys.size,
  };
}

/**
 * Debounced, abort-aware, adaptive-latency, pose_seq-ordered scorer for interactive ligand dragging.
 * Ensures stale backend responses never overwrite newer poses and prevents overlapping score requests.
 */
export class DebouncedPoseScorer {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private controller: AbortController | null = null;
  private seq = 0;
  private latestAcceptedSeq = 0;
  private lastLatencyMs = 0;

  constructor(
    private readonly debounceMs: number = 220,
    private readonly maxDebounceMs: number = 650
  ) {}

  getLatestSeq(): number {
    return this.seq;
  }

  getLastLatencyMs(): number {
    return this.lastLatencyMs;
  }

  getEffectiveDebounceMs(): number {
    if (this.debounceMs <= 0) return 0;
    const adaptive = Math.round(this.lastLatencyMs * 1.1);
    return Math.max(this.debounceMs, Math.min(this.maxDebounceMs, adaptive));
  }

  cancel(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.controller) {
      this.controller.abort();
      this.controller = null;
    }
  }

  schedule(
    reqFactory: (poseSeq: number) => DockingScoreRequest,
    executor: (req: DockingScoreRequest, signal: AbortSignal) => Promise<DockingScoreResponse>,
    callbacks: {
      onScoringStart: (poseSeq: number) => void;
      onScored: (resp: DockingScoreResponse) => void;
      onError: (err: DockingApiError) => void;
    },
    immediate: boolean = false
  ): number {
    this.cancel();
    const mySeq = ++this.seq;

    const run = async () => {
      this.timer = null;
      const ctrl = new AbortController();
      this.controller = ctrl;
      callbacks.onScoringStart(mySeq);
      const t0 = Date.now();
      try {
        const resp = await executor(reqFactory(mySeq), ctrl.signal);
        const measured = typeof resp.latency_ms === 'number' && Number.isFinite(resp.latency_ms)
          ? resp.latency_ms
          : Date.now() - t0;
        this.lastLatencyMs = measured;
        if (mySeq < this.latestAcceptedSeq || resp.pose_seq < this.latestAcceptedSeq) {
          return; // Discard stale response
        }
        this.latestAcceptedSeq = resp.pose_seq;
        callbacks.onScored(resp);
      } catch (err) {
        if (ctrl.signal.aborted) return;
        const apiErr =
          err instanceof DockingApiError
            ? err
            : new DockingApiError(err instanceof Error ? err.message : 'Scoring failed.');
        if (apiErr.isCancelled) return;
        callbacks.onError(apiErr);
      }
    };

    const delay = this.getEffectiveDebounceMs();
    if (immediate || delay <= 0) {
      void run();
    } else {
      this.timer = setTimeout(() => {
        void run();
      }, delay);
    }
    return mySeq;
  }
}
