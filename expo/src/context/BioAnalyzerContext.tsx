import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

export type ToolKey =
  | 'gc'
  | 'rc'
  | 'trans'
  | 'align'
  | 're'
  | 'orf'
  | 'primer'
  | 'codon'
  | 'mw'
  | 'mutant'
  | 'dock'
  | 'fasta'
  | 'pdb'
  | 'motif'
  | 'phylo';

export interface ToolDescriptor {
  key: ToolKey;
  label: string;
  supportsDetailedContext: boolean;
}

export const ALL_TOOL_KEYS: readonly ToolKey[] = [
  'gc',
  'rc',
  'trans',
  'align',
  're',
  'orf',
  'primer',
  'codon',
  'mw',
  'mutant',
  'dock',
  'fasta',
  'pdb',
  'motif',
  'phylo',
] as const;

export const TOOL_METADATA: Record<ToolKey, ToolDescriptor> = {
  gc: { key: 'gc', label: 'GC Content', supportsDetailedContext: true },
  rc: { key: 'rc', label: 'Reverse Complement', supportsDetailedContext: true },
  trans: { key: 'trans', label: 'Protein Translation', supportsDetailedContext: true },
  align: { key: 'align', label: 'Sequence Alignment', supportsDetailedContext: true },
  re: { key: 're', label: 'Restriction Enzymes', supportsDetailedContext: true },
  orf: { key: 'orf', label: 'ORF Finder', supportsDetailedContext: true },
  primer: { key: 'primer', label: 'Primer Designer', supportsDetailedContext: true },
  codon: { key: 'codon', label: 'Codon Usage', supportsDetailedContext: true },
  mw: { key: 'mw', label: 'Molecular Weight', supportsDetailedContext: true },
  mutant: { key: 'mutant', label: 'Mutant Viewer', supportsDetailedContext: true },
  dock: { key: 'dock', label: 'Molecular Docking', supportsDetailedContext: true },
  fasta: { key: 'fasta', label: 'FASTA Parser', supportsDetailedContext: true },
  pdb: { key: 'pdb', label: '3D PDB Viewer', supportsDetailedContext: true },
  motif: { key: 'motif', label: 'Motif Finder', supportsDetailedContext: true },
  phylo: { key: 'phylo', label: 'Phylogenetic Tree', supportsDetailedContext: true },
};

export const MAX_CONTEXT_BYTES = 16 * 1024; // 16 KB hard cap

export const DOCKING_SCIENTIFIC_GUARDRAIL =
  'AutoDock Vina scores (kcal/mol) are empirical docking scores under a rigid-receptor approximation, ' +
  'not experimental binding free energy (dG), Kd, IC50, or proof of biological efficacy.';

export const MUTANT_SCIENTIFIC_GUARDRAIL =
  'Restrained local OpenMM minimization is not a molecular dynamics trajectory. ' +
  'RMSD and clash metrics do not establish folding stability (ddG), pathogenicity, or experimental functional effects.';

export type ContextStatus = 'idle' | 'preparing' | 'running' | 'ready' | 'stale' | 'error';

export interface DockingContactSummary {
  type: string;
  receptorResidue: string;
  receptorAtom: string;
  ligandAtom: string;
  distanceA: number;
}

export interface DockingPoseSummary {
  rank: number;
  affinityKcalMol: number;
  rmsdLbA: number;
  rmsdUbA: number;
}

export interface DockingToolContext {
  kind: 'dock';
  sessionId: string | null;
  receptorName: string | null;
  ligandName: string | null;
  ligandFormat: string | null;
  selectedChains: string[];
  availableChains: string[];
  preparationStatus: 'idle' | 'preparing' | 'ready' | 'error';
  preparationWarnings: string[];
  box: {
    source: string;
    center: [number, number, number];
    size: [number, number, number];
    volumeA3: number;
  } | null;
  protonation: {
    mode: string;
    applied: boolean;
    ph: number | null;
    inputCharge: number | null;
    finalCharge: number | null;
  } | null;
  cofactors: {
    retainCurated: boolean;
    retained: string[];
    removed: string[];
    unsupportedDetected: string[];
    metalsDetected: string[];
    templateVersion: string | null;
  };
  activePose: {
    label: string;
    poseSeq: number | null;
    translationA: [number, number, number];
    rotationEulerDeg: [number, number, number];
    centroidA: [number, number, number] | null;
    nearestReceptorAtomA: number | null;
  };
  scoreStatus: 'idle' | 'scoring' | 'ready' | 'error';
  scoreIsStale: boolean;
  vinaScore: {
    totalKcalMol: number;
    ligInterKcalMol: number;
    ligIntraKcalMol: number;
    torsionsKcalMol: number;
    latencyMs: number;
  } | null;
  interactions: {
    hydrogenBonds: number;
    hydrophobicContacts: number;
    saltBridges: number;
    stericClashes: number;
    topContacts: DockingContactSummary[];
  } | null;
  optimization: {
    available: boolean;
    beforeKcalMol: number;
    afterKcalMol: number;
    latencyMs: number;
  } | null;
  autoDock: {
    jobId: string | null;
    status: string | null;
    exhaustiveness: number;
    requestedPoses: number;
    poses: DockingPoseSummary[];
  };
  activeError: string | null;
  scientificNote: string;
}

export interface MutantToolContext {
  kind: 'mutant';
  mutationId: string | null;
  structureName: string | null;
  selection: {
    chainId: string | null;
    residueNumber: number | null;
    insertionCode: string;
    wildType: string | null;
    targetAminoAcid: string | null;
  };
  executionStatus: 'idle' | 'running' | 'completed' | 'error';
  metrics: {
    localBackboneRmsdA: number | null;
    localHeavyAtomRmsdA: number | null;
    distantBackboneRmsdA: number | null;
    distantBackboneMaxDispA: number | null;
    shellRadiusA: number | null;
    neighborCount: number | null;
    wtClashesBefore: number | null;
    wtClashesAfter: number | null;
    mutantClashesBefore: number | null;
    mutantClashesAfter: number | null;
    missingAtomsAdded: number | null;
    missingResiduesDetected: number | null;
  } | null;
  protocol: {
    engine: string | null;
    forceField: string | null;
    solventModel: string | null;
    platform: string | null;
    runtimeSeconds: number | null;
  } | null;
  animation: {
    activeFrameIndex: number;
    totalFrames: number;
    activeFrameLabel: string | null;
    viewMode: 'mutant' | 'wt';
    isEndpointOnly: boolean;
    protocolNote: string | null;
  };
  timelineSummary: {
    completedStages: number;
    totalStages: number;
    failedStage: string | null;
  };
  savedHistoryCount: number;
  activeError: string | null;
  scientificNote: string;
}

export interface GenericToolContext {
  kind: 'generic';
  summary: Record<string, string | number | boolean | null | string[]>;
  warnings: string[];
  activeError: string | null;
}

export type ToolContextPayload = DockingToolContext | MutantToolContext | GenericToolContext;

export interface BioAnalyzerContextSnapshot {
  schemaVersion: '1.0';
  toolKey: ToolKey;
  toolLabel: string;
  status: ContextStatus;
  capturedAt: string;
  analysisId: string | null;
  data: ToolContextPayload;
}

export type ContextAvailability =
  | 'current'
  | 'preserved_from_previous_tool'
  | 'unsupported_tool'
  | 'empty';

export interface ResolvedHelixBotContext {
  activeTab: ToolKey;
  activeToolLabel: string;
  activeSupportsDetailedContext: boolean;
  availability: ContextAvailability;
  activeSnapshot: BioAnalyzerContextSnapshot | null;
  preservedSnapshot: BioAnalyzerContextSnapshot | null;
  headerIndicator: string;
  secondaryIndicator: string | null;
}

// ─── SANITIZATION & SAFETY HELPERS ───

const RAW_BIO_CONTENT_PATTERNS = [
  /(?:^|\n)(?:ATOM  |HETATM)\s+\d+/m,
  /M\s+END/m,
  /V2000|V3000/m,
  /(?:^|\n)(?:ROOT|ENDROOT|BRANCH\s+\d+)/m,
  /(?:^|\n)>[A-Za-z0-9_|\-.]+/m,
];

const SENSITIVE_PATTERN =
  /(?:Bearer\s+[A-Za-z0-9._-]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|(?:sk|gsk|pk|sb_secret|service_role)[_-][A-Za-z0-9_-]{8,})/gi;

export function sanitizeContextString(value: unknown, maxLen: number = 180): string | null {
  if (typeof value !== 'string') return null;
  let cleaned = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ').trim();
  if (!cleaned) return null;
  for (const pat of RAW_BIO_CONTENT_PATTERNS) {
    if (pat.test(cleaned)) {
      return '[omitted raw structure/sequence file content]';
    }
  }
  cleaned = cleaned.replace(SENSITIVE_PATTERN, '[redacted]');
  if (cleaned.length > maxLen) {
    return `${cleaned.slice(0, maxLen - 1)}…`;
  }
  return cleaned;
}

function safeFiniteNumber(val: unknown, decimals?: number): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (typeof decimals === 'number') {
    return Number(val.toFixed(decimals));
  }
  return val;
}

function safeTuple3(val: unknown, decimals: number = 3): [number, number, number] | null {
  if (!Array.isArray(val) || val.length !== 3) return null;
  const nums = val.map(v => safeFiniteNumber(v, decimals));
  if (nums.some(n => n === null)) return null;
  return [nums[0] as number, nums[1] as number, nums[2] as number];
}

function sanitizeStringArray(arr: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(arr)) return [];
  const out: string[] = [];
  for (const item of arr) {
    if (out.length >= maxItems) break;
    const s = sanitizeContextString(item, maxLen);
    if (s) out.push(s);
  }
  return out;
}

function utf8ByteLength(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

export function sanitizeDockingContext(raw: DockingToolContext): DockingToolContext {
  const safeScore =
    !raw.scoreIsStale && raw.scoreStatus === 'ready' && raw.vinaScore
      ? {
          totalKcalMol: safeFiniteNumber(raw.vinaScore.totalKcalMol, 3) ?? 0,
          ligInterKcalMol: safeFiniteNumber(raw.vinaScore.ligInterKcalMol, 3) ?? 0,
          ligIntraKcalMol: safeFiniteNumber(raw.vinaScore.ligIntraKcalMol, 3) ?? 0,
          torsionsKcalMol: safeFiniteNumber(raw.vinaScore.torsionsKcalMol, 3) ?? 0,
          latencyMs: safeFiniteNumber(raw.vinaScore.latencyMs, 1) ?? 0,
        }
      : null;

  const safeInteractions =
    !raw.scoreIsStale && raw.scoreStatus === 'ready' && raw.interactions
      ? {
          hydrogenBonds: Math.max(0, Math.round(raw.interactions.hydrogenBonds || 0)),
          hydrophobicContacts: Math.max(0, Math.round(raw.interactions.hydrophobicContacts || 0)),
          saltBridges: Math.max(0, Math.round(raw.interactions.saltBridges || 0)),
          stericClashes: Math.max(0, Math.round(raw.interactions.stericClashes || 0)),
          topContacts: (raw.interactions.topContacts || []).slice(0, 12).map(c => ({
            type: sanitizeContextString(c.type, 32) || 'contact',
            receptorResidue: sanitizeContextString(c.receptorResidue, 24) || '?',
            receptorAtom: sanitizeContextString(c.receptorAtom, 12) || '?',
            ligandAtom: sanitizeContextString(c.ligandAtom, 12) || '?',
            distanceA: safeFiniteNumber(c.distanceA, 3) ?? 0,
          })),
        }
      : null;

  const safeBox = raw.box
    ? (() => {
        const center = safeTuple3(raw.box.center, 2);
        const size = safeTuple3(raw.box.size, 2);
        if (!center || !size) return null;
        return {
          source: sanitizeContextString(raw.box.source, 64) || 'custom',
          center,
          size,
          volumeA3: Math.round(size[0] * size[1] * size[2]),
        };
      })()
    : null;

  return {
    kind: 'dock',
    sessionId: sanitizeContextString(raw.sessionId, 64),
    receptorName: sanitizeContextString(raw.receptorName, 100),
    ligandName: sanitizeContextString(raw.ligandName, 100),
    ligandFormat: sanitizeContextString(raw.ligandFormat, 16),
    selectedChains: sanitizeStringArray(raw.selectedChains, 16, 8),
    availableChains: sanitizeStringArray(raw.availableChains, 16, 8),
    preparationStatus: raw.preparationStatus,
    preparationWarnings: sanitizeStringArray(raw.preparationWarnings, 8, 220),
    box: safeBox,
    protonation: raw.protonation
      ? {
          mode: sanitizeContextString(raw.protonation.mode, 32) || 'preserve_input',
          applied: Boolean(raw.protonation.applied),
          ph: safeFiniteNumber(raw.protonation.ph, 2),
          inputCharge: safeFiniteNumber(raw.protonation.inputCharge, 0),
          finalCharge: safeFiniteNumber(raw.protonation.finalCharge, 0),
        }
      : null,
    cofactors: {
      retainCurated: Boolean(raw.cofactors.retainCurated),
      retained: sanitizeStringArray(raw.cofactors.retained, 10, 32),
      removed: sanitizeStringArray(raw.cofactors.removed, 10, 32),
      unsupportedDetected: sanitizeStringArray(raw.cofactors.unsupportedDetected, 10, 32),
      metalsDetected: sanitizeStringArray(raw.cofactors.metalsDetected, 10, 32),
      templateVersion: sanitizeContextString(raw.cofactors.templateVersion, 24),
    },
    activePose: {
      label: sanitizeContextString(raw.activePose.label, 64) || 'Prepared Ligand',
      poseSeq: safeFiniteNumber(raw.activePose.poseSeq, 0),
      translationA: safeTuple3(raw.activePose.translationA, 3) || [0, 0, 0],
      rotationEulerDeg: safeTuple3(raw.activePose.rotationEulerDeg, 1) || [0, 0, 0],
      centroidA: safeTuple3(raw.activePose.centroidA, 2),
      nearestReceptorAtomA: safeFiniteNumber(raw.activePose.nearestReceptorAtomA, 3),
    },
    scoreStatus: raw.scoreStatus,
    scoreIsStale: Boolean(raw.scoreIsStale),
    vinaScore: safeScore,
    interactions: safeInteractions,
    optimization: raw.optimization
      ? {
          available: Boolean(raw.optimization.available),
          beforeKcalMol: safeFiniteNumber(raw.optimization.beforeKcalMol, 3) ?? 0,
          afterKcalMol: safeFiniteNumber(raw.optimization.afterKcalMol, 3) ?? 0,
          latencyMs: safeFiniteNumber(raw.optimization.latencyMs, 1) ?? 0,
        }
      : null,
    autoDock: {
      jobId: sanitizeContextString(raw.autoDock.jobId, 64),
      status: sanitizeContextString(raw.autoDock.status, 24),
      exhaustiveness: safeFiniteNumber(raw.autoDock.exhaustiveness, 0) ?? 8,
      requestedPoses: safeFiniteNumber(raw.autoDock.requestedPoses, 0) ?? 9,
      poses: (raw.autoDock.poses || []).slice(0, 10).map(p => ({
        rank: Math.max(1, Math.round(p.rank || 1)),
        affinityKcalMol: safeFiniteNumber(p.affinityKcalMol, 3) ?? 0,
        rmsdLbA: Math.max(0, safeFiniteNumber(p.rmsdLbA, 3) ?? 0),
        rmsdUbA: Math.max(0, safeFiniteNumber(p.rmsdUbA, 3) ?? 0),
      })),
    },
    activeError: sanitizeContextString(raw.activeError, 240),
    scientificNote: DOCKING_SCIENTIFIC_GUARDRAIL,
  };
}

export function sanitizeMutantContext(raw: MutantToolContext): MutantToolContext {
  return {
    kind: 'mutant',
    mutationId: sanitizeContextString(raw.mutationId, 64),
    structureName: sanitizeContextString(raw.structureName, 100),
    selection: {
      chainId: sanitizeContextString(raw.selection.chainId, 4),
      residueNumber: safeFiniteNumber(raw.selection.residueNumber, 0),
      insertionCode: sanitizeContextString(raw.selection.insertionCode, 2) || '',
      wildType: sanitizeContextString(raw.selection.wildType, 8),
      targetAminoAcid: sanitizeContextString(raw.selection.targetAminoAcid, 8),
    },
    executionStatus: raw.executionStatus,
    metrics: raw.metrics
      ? {
          localBackboneRmsdA: safeFiniteNumber(raw.metrics.localBackboneRmsdA, 4),
          localHeavyAtomRmsdA: safeFiniteNumber(raw.metrics.localHeavyAtomRmsdA, 4),
          distantBackboneRmsdA: safeFiniteNumber(raw.metrics.distantBackboneRmsdA, 4),
          distantBackboneMaxDispA: safeFiniteNumber(raw.metrics.distantBackboneMaxDispA, 4),
          shellRadiusA: safeFiniteNumber(raw.metrics.shellRadiusA, 2),
          neighborCount: safeFiniteNumber(raw.metrics.neighborCount, 0),
          wtClashesBefore: safeFiniteNumber(raw.metrics.wtClashesBefore, 0),
          wtClashesAfter: safeFiniteNumber(raw.metrics.wtClashesAfter, 0),
          mutantClashesBefore: safeFiniteNumber(raw.metrics.mutantClashesBefore, 0),
          mutantClashesAfter: safeFiniteNumber(raw.metrics.mutantClashesAfter, 0),
          missingAtomsAdded: safeFiniteNumber(raw.metrics.missingAtomsAdded, 0),
          missingResiduesDetected: safeFiniteNumber(raw.metrics.missingResiduesDetected, 0),
        }
      : null,
    protocol: raw.protocol
      ? {
          engine: sanitizeContextString(raw.protocol.engine, 48),
          forceField: sanitizeContextString(raw.protocol.forceField, 64),
          solventModel: sanitizeContextString(raw.protocol.solventModel, 48),
          platform: sanitizeContextString(raw.protocol.platform, 24),
          runtimeSeconds: safeFiniteNumber(raw.protocol.runtimeSeconds, 2),
        }
      : null,
    animation: {
      activeFrameIndex: Math.max(0, Math.round(raw.animation.activeFrameIndex || 0)),
      totalFrames: Math.max(0, Math.round(raw.animation.totalFrames || 0)),
      activeFrameLabel: sanitizeContextString(raw.animation.activeFrameLabel, 64),
      viewMode: raw.animation.viewMode === 'wt' ? 'wt' : 'mutant',
      isEndpointOnly: Boolean(raw.animation.isEndpointOnly),
      protocolNote: sanitizeContextString(raw.animation.protocolNote, 240),
    },
    timelineSummary: {
      completedStages: Math.max(0, Math.round(raw.timelineSummary.completedStages || 0)),
      totalStages: Math.max(0, Math.round(raw.timelineSummary.totalStages || 0)),
      failedStage: sanitizeContextString(raw.timelineSummary.failedStage, 64),
    },
    savedHistoryCount: Math.max(0, Math.round(raw.savedHistoryCount || 0)),
    activeError: sanitizeContextString(raw.activeError, 240),
    scientificNote: MUTANT_SCIENTIFIC_GUARDRAIL,
  };
}

export function sanitizeGenericContext(raw: GenericToolContext): GenericToolContext {
  const safeSummary: Record<string, string | number | boolean | null | string[]> = {};
  const entries = Object.entries(raw.summary || {}).slice(0, 24);
  for (const [k, v] of entries) {
    const cleanKey = sanitizeContextString(k, 40);
    if (!cleanKey) continue;
    if (typeof v === 'number') safeSummary[cleanKey] = safeFiniteNumber(v);
    else if (typeof v === 'boolean' || v === null) safeSummary[cleanKey] = v;
    else if (typeof v === 'string') safeSummary[cleanKey] = sanitizeContextString(v, 240);
    else if (Array.isArray(v)) safeSummary[cleanKey] = sanitizeStringArray(v, 10, 120);
  }
  return {
    kind: 'generic',
    summary: safeSummary,
    warnings: sanitizeStringArray(raw.warnings, 6, 180),
    activeError: sanitizeContextString(raw.activeError, 240),
  };
}

/**
 * Enforce the 16 KB serialized context cap by trimming optional verbose lists
 * without ever corrupting core numeric metrics.
 */
export function enforceContextSizeLimit(
  snapshot: BioAnalyzerContextSnapshot,
  maxBytes: number = MAX_CONTEXT_BYTES
): BioAnalyzerContextSnapshot {
  let json = JSON.stringify(snapshot);
  if (utf8ByteLength(json) <= maxBytes) return snapshot;

  const clone: BioAnalyzerContextSnapshot = JSON.parse(json);
  if (clone.data.kind === 'dock') {
    if (clone.data.interactions && clone.data.interactions.topContacts.length > 4) {
      clone.data.interactions.topContacts = clone.data.interactions.topContacts.slice(0, 4);
    }
    json = JSON.stringify(clone);
    if (utf8ByteLength(json) <= maxBytes) return clone;

    if (clone.data.autoDock.poses.length > 5) {
      clone.data.autoDock.poses = clone.data.autoDock.poses.slice(0, 5);
    }
    if (clone.data.preparationWarnings.length > 3) {
      clone.data.preparationWarnings = clone.data.preparationWarnings.slice(0, 3);
    }
    json = JSON.stringify(clone);
    if (utf8ByteLength(json) <= maxBytes) return clone;

    if (clone.data.interactions) {
      clone.data.interactions.topContacts = [];
    }
  } else if (clone.data.kind === 'generic') {
    clone.data.warnings = clone.data.warnings.slice(0, 2);
  }
  return clone;
}

export function serializeContextSnapshot(snapshot: BioAnalyzerContextSnapshot): string {
  return JSON.stringify(enforceContextSizeLimit(snapshot));
}

function formatSnapshotBrief(snap: BioAnalyzerContextSnapshot): string {
  if (snap.data.kind === 'dock') {
    const d = snap.data;
    if (d.vinaScore && !d.scoreIsStale) {
      return `${d.activePose.label} · ${d.vinaScore.totalKcalMol.toFixed(2)} kcal/mol`;
    }
    if (d.activeError) return 'Error';
    if (d.preparationStatus === 'ready') return d.activePose.label;
    if (d.receptorName) return d.receptorName;
    return 'No session prepared';
  }
  if (snap.data.kind === 'mutant') {
    const m = snap.data;
    const sel = m.selection;
    if (sel.chainId && sel.wildType && sel.residueNumber !== null && sel.targetAminoAcid) {
      const frameNote =
        m.animation.totalFrames > 0
          ? ` · Frame ${m.animation.activeFrameIndex + 1}/${m.animation.totalFrames}`
          : '';
      return `Chain ${sel.chainId} · ${sel.wildType}${sel.residueNumber}${sel.insertionCode} → ${sel.targetAminoAcid}${frameNote}`;
    }
    if (m.structureName) return m.structureName;
    return 'No structure loaded';
  }
  if (snap.data.kind === 'generic') {
    const headline = snap.data.summary?.headline;
    if (typeof headline === 'string' && headline.trim()) return headline.trim();
  }
  return snap.status;
}

export function resolveHelixBotContext(
  activeTab: ToolKey,
  snapshotsByTool: Partial<Record<ToolKey, BioAnalyzerContextSnapshot>>,
  lastPublishedTool: ToolKey | null
): ResolvedHelixBotContext {
  const meta = TOOL_METADATA[activeTab];
  const activeSnapshot = snapshotsByTool[activeTab] ?? null;
  const preservedSnapshot =
    lastPublishedTool && lastPublishedTool !== activeTab
      ? snapshotsByTool[lastPublishedTool] ?? null
      : null;

  if (!meta.supportsDetailedContext) {
    return {
      activeTab,
      activeToolLabel: meta.label,
      activeSupportsDetailedContext: false,
      availability: preservedSnapshot ? 'preserved_from_previous_tool' : 'unsupported_tool',
      activeSnapshot: null,
      preservedSnapshot,
      headerIndicator: `Context: ${meta.label} · Detailed context not yet supported`,
      secondaryIndicator: preservedSnapshot
        ? `Previous analysis: ${preservedSnapshot.toolLabel} · ${formatSnapshotBrief(preservedSnapshot)}`
        : null,
    };
  }

  if (activeSnapshot) {
    return {
      activeTab,
      activeToolLabel: meta.label,
      activeSupportsDetailedContext: true,
      availability: 'current',
      activeSnapshot,
      preservedSnapshot,
      headerIndicator: `Context: ${meta.label} · Results available`,
      secondaryIndicator: formatSnapshotBrief(activeSnapshot),
    };
  }

  if (preservedSnapshot) {
    return {
      activeTab,
      activeToolLabel: meta.label,
      activeSupportsDetailedContext: true,
      availability: 'preserved_from_previous_tool',
      activeSnapshot: null,
      preservedSnapshot,
      headerIndicator: `Context: Previous analysis (${preservedSnapshot.toolLabel}) · Results available`,
      secondaryIndicator: formatSnapshotBrief(preservedSnapshot),
    };
  }

  return {
    activeTab,
    activeToolLabel: meta.label,
    activeSupportsDetailedContext: true,
    availability: 'empty',
    activeSnapshot: null,
    preservedSnapshot: null,
    headerIndicator: 'Context: No analysis results available',
    secondaryIndicator: `Active tool: ${meta.label}`,
  };
}

// ─── REACT CONTEXT PROVIDER & HOOK ───

interface BioAnalyzerContextValue {
  activeTab: ToolKey;
  snapshotsByTool: Partial<Record<ToolKey, BioAnalyzerContextSnapshot>>;
  lastPublishedTool: ToolKey | null;
  resolved: ResolvedHelixBotContext;
  publishToolContext: (
    toolKey: ToolKey,
    params: {
      status: ContextStatus;
      analysisId?: string | null;
      data: ToolContextPayload;
    }
  ) => void;
  clearToolContext: (toolKey?: ToolKey) => void;
  clearAllContext: () => void;
}

const BioAnalyzerContext = createContext<BioAnalyzerContextValue | null>(null);

export function BioAnalyzerContextProvider({
  activeTab,
  children,
}: {
  activeTab: ToolKey;
  children: React.ReactNode;
}) {
  const [snapshotsByTool, setSnapshotsByTool] = useState<Partial<Record<ToolKey, BioAnalyzerContextSnapshot>>>({});
  const [lastPublishedTool, setLastPublishedTool] = useState<ToolKey | null>(null);
  const lastFingerprintsRef = useRef<Partial<Record<ToolKey, string>>>({});

  const publishToolContext = useCallback(
    (
      toolKey: ToolKey,
      params: {
        status: ContextStatus;
        analysisId?: string | null;
        data: ToolContextPayload;
      }
    ) => {
      let cleanData: ToolContextPayload;
      if (params.data.kind === 'dock') {
        cleanData = sanitizeDockingContext(params.data);
      } else if (params.data.kind === 'mutant') {
        cleanData = sanitizeMutantContext(params.data);
      } else {
        cleanData = sanitizeGenericContext(params.data);
      }

      const candidate: BioAnalyzerContextSnapshot = enforceContextSizeLimit({
        schemaVersion: '1.0',
        toolKey,
        toolLabel: TOOL_METADATA[toolKey].label,
        status: params.status,
        capturedAt: new Date().toISOString(),
        analysisId: sanitizeContextString(params.analysisId ?? null, 64),
        data: cleanData,
      });

      // Compare structural fingerprint excluding capturedAt to prevent render loops
      const fingerprint = JSON.stringify({
        status: candidate.status,
        analysisId: candidate.analysisId,
        data: candidate.data,
      });
      if (lastFingerprintsRef.current[toolKey] === fingerprint) {
        return;
      }
      lastFingerprintsRef.current[toolKey] = fingerprint;

      setSnapshotsByTool(prev => ({ ...prev, [toolKey]: candidate }));
      setLastPublishedTool(toolKey);
    },
    []
  );

  const clearToolContext = useCallback((toolKey?: ToolKey) => {
    if (!toolKey) {
      lastFingerprintsRef.current = {};
      setSnapshotsByTool({});
      setLastPublishedTool(null);
      return;
    }
    delete lastFingerprintsRef.current[toolKey];
    setSnapshotsByTool(prev => {
      const next = { ...prev };
      delete next[toolKey];
      setLastPublishedTool(curr => {
        if (curr !== toolKey) return curr;
        const remaining = Object.keys(next) as ToolKey[];
        return remaining.length > 0 ? remaining[remaining.length - 1] : null;
      });
      return next;
    });
  }, []);

  const clearAllContext = useCallback(() => {
    clearToolContext();
  }, [clearToolContext]);

  const resolved = useMemo(
    () => resolveHelixBotContext(activeTab, snapshotsByTool, lastPublishedTool),
    [activeTab, snapshotsByTool, lastPublishedTool]
  );

  const value = useMemo<BioAnalyzerContextValue>(
    () => ({
      activeTab,
      snapshotsByTool,
      lastPublishedTool,
      resolved,
      publishToolContext,
      clearToolContext,
      clearAllContext,
    }),
    [activeTab, snapshotsByTool, lastPublishedTool, resolved, publishToolContext, clearToolContext, clearAllContext]
  );

  return <BioAnalyzerContext.Provider value={value}>{children}</BioAnalyzerContext.Provider>;
}

export function useBioAnalyzerContext(): BioAnalyzerContextValue {
  const ctx = useContext(BioAnalyzerContext);
  if (!ctx) {
    throw new Error('useBioAnalyzerContext must be used inside BioAnalyzerContextProvider');
  }
  return ctx;
}
