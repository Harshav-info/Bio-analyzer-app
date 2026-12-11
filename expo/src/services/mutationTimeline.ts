import {
  MutateStructureRequest,
  MutateStructureResponse,
  MutationApiError,
  MutationApiErrorKind,
  TimelineStageEvent,
} from './mutationApi';

export type TimelineStageStatus = 'pending' | 'active' | 'completed' | 'failed' | 'cancelled';

export type TimelineStageKey =
  | 'structure_uploaded'
  | 'structure_validated'
  | 'mutation_params_validated'
  | 'wt_prepared'
  | 'mutant_generated'
  | 'local_environment_prepared'
  | 'energy_minimization_completed'
  | 'metrics_calculated'
  | 'result_returned'
  | 'visualization_ready';

export interface MutationTimelineStage {
  key: TimelineStageKey;
  label: string;
  source: 'frontend' | 'backend';
  status: TimelineStageStatus;
  detail?: string;
  completedAt?: string;
  durationMs?: number;
}

export interface MutationHistoryMetrics {
  localShellResidueCount: number;
  neighborCountWT: number;
  neighborCountMutant: number;
  localBackboneRmsdAngstrom: number;
  localHeavyAtomRmsdAngstrom: number;
  distantBackboneMutantRmsdAngstrom: number;
  distantBackboneMutantMaxDispAngstrom: number;
  clashesWTBefore: number;
  clashesWTAfter: number;
  clashesMutantBefore: number;
  clashesMutantAfter: number;
  runtimeSeconds: number;
}

export interface MutationHistoryRecord {
  id: string;
  createdAt: string;
  structureName: string;
  chainId: string;
  residueNumber: number;
  insertionCode: string;
  wildTypeResidue: string;
  targetAminoAcid: string;
  status: 'completed' | 'failed' | 'cancelled';
  metrics?: MutationHistoryMetrics;
  errorMessage?: string;
  errorKind?: MutationApiErrorKind;
  timelineEvents?: TimelineStageEvent[];
  response?: MutateStructureResponse;
}

const STAGE_DEFINITIONS: ReadonlyArray<{
  key: TimelineStageKey;
  label: string;
  source: 'frontend' | 'backend';
}> = [
  { key: 'structure_uploaded', label: 'Structure uploaded', source: 'frontend' },
  { key: 'structure_validated', label: 'Structure validated', source: 'frontend' },
  { key: 'mutation_params_validated', label: 'Mutation parameters validated', source: 'frontend' },
  { key: 'wt_prepared', label: 'Wild-type structure prepared', source: 'backend' },
  { key: 'mutant_generated', label: 'Mutant structure generated', source: 'backend' },
  { key: 'local_environment_prepared', label: 'Local environment & force field prepared', source: 'backend' },
  { key: 'energy_minimization_completed', label: 'Restrained local minimization completed', source: 'backend' },
  { key: 'metrics_calculated', label: 'Structural metrics calculated', source: 'backend' },
  { key: 'result_returned', label: 'Mutation result returned', source: 'frontend' },
  { key: 'visualization_ready', label: 'Visualization ready', source: 'frontend' },
];

export function createInitialTimeline(): MutationTimelineStage[] {
  return STAGE_DEFINITIONS.map(def => ({
    key: def.key,
    label: def.label,
    source: def.source,
    status: 'pending',
  }));
}

export function markStructureUploaded(
  fileName: string,
  residueCount: number,
  nowIso: string = new Date().toISOString()
): MutationTimelineStage[] {
  return createInitialTimeline().map(stage => {
    if (stage.key === 'structure_uploaded') {
      return {
        ...stage,
        status: 'completed',
        completedAt: nowIso,
        detail: `Loaded ${fileName || 'uploaded PDB'}.`,
      };
    }
    if (stage.key === 'structure_validated') {
      return {
        ...stage,
        status: 'completed',
        completedAt: nowIso,
        detail: `Parsed ${residueCount} standard protein residue${residueCount === 1 ? '' : 's'} with CA coordinates.`,
      };
    }
    return stage;
  });
}

export function markStructureValidationFailed(
  fileName: string,
  errorMessage: string,
  nowIso: string = new Date().toISOString()
): MutationTimelineStage[] {
  return createInitialTimeline().map(stage => {
    if (stage.key === 'structure_uploaded') {
      return {
        ...stage,
        status: 'completed',
        completedAt: nowIso,
        detail: `Loaded ${fileName || 'uploaded file'}.`,
      };
    }
    if (stage.key === 'structure_validated') {
      return {
        ...stage,
        status: 'failed',
        completedAt: nowIso,
        detail: errorMessage,
      };
    }
    return stage;
  });
}

export function markParamsSelected(
  stages: MutationTimelineStage[],
  summary: string,
  nowIso: string = new Date().toISOString()
): MutationTimelineStage[] {
  return stages.map(stage => {
    if (stage.key === 'structure_uploaded' || stage.key === 'structure_validated') {
      return stage;
    }
    if (stage.key === 'mutation_params_validated') {
      return {
        ...stage,
        status: 'completed',
        completedAt: nowIso,
        detail: summary,
      };
    }
    return {
      key: stage.key,
      label: stage.label,
      source: stage.source,
      status: 'pending',
    };
  });
}

export function markMutationRequestStarted(
  stages: MutationTimelineStage[],
  summary: string,
  nowIso: string = new Date().toISOString()
): MutationTimelineStage[] {
  return stages.map(stage => {
    if (stage.key === 'structure_uploaded' || stage.key === 'structure_validated') {
      return stage.status === 'completed'
        ? stage
        : { ...stage, status: 'completed', completedAt: nowIso };
    }
    if (stage.key === 'mutation_params_validated') {
      return {
        ...stage,
        status: 'completed',
        completedAt: nowIso,
        detail: summary,
      };
    }
    // Honest tracking: FastAPI executes synchronously and returns stage events upon completion.
    // Mark only the first backend stage as active and keep downstream backend stages pending.
    if (stage.key === 'wt_prepared') {
      return {
        ...stage,
        status: 'active',
        detail: 'Running server-side PDBFixer + OpenMM CPU pipeline (backend stage timings report upon completion)…',
      };
    }
    return {
      key: stage.key,
      label: stage.label,
      source: stage.source,
      status: 'pending',
    };
  });
}

export function markMutationRequestSucceeded(
  stages: MutationTimelineStage[],
  response: MutateStructureResponse,
  nowIso: string = new Date().toISOString()
): MutationTimelineStage[] {
  const eventByKey = new Map<string, TimelineStageEvent>();
  for (const ev of response.timeline_events ?? []) {
    eventByKey.set(ev.key, ev);
  }

  return stages.map(stage => {
    const backendEv = eventByKey.get(stage.key);
    if (backendEv) {
      return {
        ...stage,
        label: backendEv.label || stage.label,
        status: backendEv.status === 'failed' ? 'failed' : 'completed',
        completedAt: backendEv.completed_at,
        durationMs: backendEv.duration_ms,
        detail: backendEv.detail,
      };
    }
    if (stage.key === 'structure_uploaded' || stage.key === 'structure_validated' || stage.key === 'mutation_params_validated') {
      return stage.status === 'completed'
        ? stage
        : { ...stage, status: 'completed', completedAt: nowIso };
    }
    if (stage.source === 'backend') {
      // Backend completed successfully even if an older backend omitted timeline_events
      return {
        ...stage,
        status: 'completed',
        completedAt: nowIso,
        detail: stage.detail || 'Completed on backend.',
      };
    }
    if (stage.key === 'result_returned') {
      return {
        ...stage,
        status: 'completed',
        completedAt: nowIso,
        durationMs: Math.round(response.runtime_seconds * 1000),
        detail: `Received WT & Mutant PDB structures (${response.requested_mutation}) in ${response.runtime_seconds.toFixed(1)}s.`,
      };
    }
    if (stage.key === 'visualization_ready') {
      return {
        ...stage,
        status: 'completed',
        completedAt: nowIso,
        detail: '3Dmol viewer updated with minimized Wild-Type and Mutant structures.',
      };
    }
    return stage;
  });
}

export function markMutationRequestFailed(
  stages: MutationTimelineStage[],
  errorKind: MutationApiErrorKind,
  errorMessage: string,
  nowIso: string = new Date().toISOString()
): MutationTimelineStage[] {
  const failKey: TimelineStageKey =
    errorKind === 'validation' ? 'mutation_params_validated' : 'wt_prepared';

  let reachedFailed = false;
  return stages.map(stage => {
    if (stage.key === failKey) {
      reachedFailed = true;
      return {
        ...stage,
        status: 'failed',
        completedAt: nowIso,
        detail: errorMessage,
      };
    }
    if (reachedFailed) {
      return {
        key: stage.key,
        label: stage.label,
        source: stage.source,
        status: 'pending',
      };
    }
    return stage;
  });
}

export function markMutationRequestCancelled(
  stages: MutationTimelineStage[],
  nowIso: string = new Date().toISOString()
): MutationTimelineStage[] {
  let foundActive = false;
  return stages.map(stage => {
    if (!foundActive && stage.status === 'active') {
      foundActive = true;
      return {
        ...stage,
        status: 'cancelled',
        completedAt: nowIso,
        detail: 'Cancelled by user before backend completion.',
      };
    }
    if (foundActive) {
      return {
        key: stage.key,
        label: stage.label,
        source: stage.source,
        status: 'pending',
      };
    }
    return stage;
  });
}

export function createCompletedHistoryRecord(
  structureName: string,
  response: MutateStructureResponse,
  nowIso: string = new Date().toISOString()
): MutationHistoryRecord {
  return {
    id: response.mutation_id,
    createdAt: nowIso,
    structureName: structureName || 'Uploaded PDB',
    chainId: response.chain_id,
    residueNumber: response.residue_number,
    insertionCode: response.insertion_code,
    wildTypeResidue: response.wild_type_residue,
    targetAminoAcid: response.mutant_residue,
    status: 'completed',
    metrics: {
      localShellResidueCount: response.local_shell_residue_count,
      neighborCountWT: response.neighbor_counts.wild_type,
      neighborCountMutant: response.neighbor_counts.mutant,
      localBackboneRmsdAngstrom: response.local_backbone_rmsd_angstrom,
      localHeavyAtomRmsdAngstrom: response.local_heavy_atom_rmsd_angstrom,
      distantBackboneMutantRmsdAngstrom: response.distant_backbone.mutant_rmsd_angstrom,
      distantBackboneMutantMaxDispAngstrom: response.distant_backbone.mutant_max_disp_angstrom,
      clashesWTBefore: response.clashes.wild_type_before,
      clashesWTAfter: response.clashes.wild_type_after,
      clashesMutantBefore: response.clashes.mutant_before,
      clashesMutantAfter: response.clashes.mutant_after,
      runtimeSeconds: response.runtime_seconds,
    },
    timelineEvents: response.timeline_events ?? [],
    response,
  };
}

export function createUnsuccessfulHistoryRecord(
  structureName: string,
  payload: Pick<
    MutateStructureRequest,
    'chain_id' | 'residue_number' | 'insertion_code' | 'expected_wild_type' | 'target_amino_acid'
  >,
  status: 'failed' | 'cancelled',
  errorMessage: string,
  errorKind?: MutationApiErrorKind,
  nowIso: string = new Date().toISOString()
): MutationHistoryRecord {
  return {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: nowIso,
    structureName: structureName || 'Uploaded PDB',
    chainId: payload.chain_id,
    residueNumber: payload.residue_number,
    insertionCode: payload.insertion_code || '',
    wildTypeResidue: payload.expected_wild_type,
    targetAminoAcid: payload.target_amino_acid,
    status,
    errorMessage,
    errorKind,
  };
}

export function prependHistoryRecord(
  history: MutationHistoryRecord[],
  record: MutationHistoryRecord,
  maxItems: number = 25
): MutationHistoryRecord[] {
  const deduped = history.filter(item => item.id !== record.id);
  return [record, ...deduped].slice(0, maxItems);
}

/**
 * Coordinates a single mutation execution with duplicate-submission guard,
 * cancellation via AbortController, honest timeline updates, and history recording.
 */
export class MutationWorkflowController {
  private running = false;
  private abortController: AbortController | null = null;
  private timeline: MutationTimelineStage[] = createInitialTimeline();
  private history: MutationHistoryRecord[] = [];

  isRunning(): boolean {
    return this.running;
  }

  getTimeline(): MutationTimelineStage[] {
    return this.timeline;
  }

  getHistory(): MutationHistoryRecord[] {
    return this.history;
  }

  onStructureUploaded(fileName: string, residueCount: number): MutationTimelineStage[] {
    this.timeline = markStructureUploaded(fileName, residueCount);
    return this.timeline;
  }

  onStructureValidationFailed(fileName: string, errorMessage: string): MutationTimelineStage[] {
    this.timeline = markStructureValidationFailed(fileName, errorMessage);
    return this.timeline;
  }

  cancel(): boolean {
    if (!this.running || !this.abortController) return false;
    this.abortController.abort();
    return true;
  }

  async run(
    structureName: string,
    payload: MutateStructureRequest,
    executor: (
      req: MutateStructureRequest,
      opts: { signal: AbortSignal }
    ) => Promise<MutateStructureResponse>
  ): Promise<{
    accepted: boolean;
    response?: MutateStructureResponse;
    error?: MutationApiError;
    timeline: MutationTimelineStage[];
    history: MutationHistoryRecord[];
  }> {
    if (this.running) {
      return {
        accepted: false,
        timeline: this.timeline,
        history: this.history,
      };
    }

    const summary = `Chain ${payload.chain_id || '—'} · ${payload.expected_wild_type}${payload.residue_number}${payload.insertion_code || ''} → ${payload.target_amino_acid}`;
    this.running = true;
    const controller = new AbortController();
    this.abortController = controller;
    this.timeline = markMutationRequestStarted(this.timeline, summary);

    try {
      const response = await executor(payload, { signal: controller.signal });
      this.timeline = markMutationRequestSucceeded(this.timeline, response);
      const record = createCompletedHistoryRecord(structureName, response);
      this.history = prependHistoryRecord(this.history, record);
      return {
        accepted: true,
        response,
        timeline: this.timeline,
        history: this.history,
      };
    } catch (err) {
      const apiErr =
        err instanceof MutationApiError
          ? err
          : new MutationApiError(
              'unavailable',
              'Structural mutation modelling is temporarily unavailable.'
            );

      if (apiErr.kind === 'cancelled') {
        this.timeline = markMutationRequestCancelled(this.timeline);
        const record = createUnsuccessfulHistoryRecord(
          structureName,
          payload,
          'cancelled',
          apiErr.message,
          'cancelled'
        );
        this.history = prependHistoryRecord(this.history, record);
      } else {
        this.timeline = markMutationRequestFailed(this.timeline, apiErr.kind, apiErr.message);
        const record = createUnsuccessfulHistoryRecord(
          structureName,
          payload,
          'failed',
          apiErr.message,
          apiErr.kind
        );
        this.history = prependHistoryRecord(this.history, record);
      }

      return {
        accepted: true,
        error: apiErr,
        timeline: this.timeline,
        history: this.history,
      };
    } finally {
      this.abortController = null;
      this.running = false;
    }
  }
}
