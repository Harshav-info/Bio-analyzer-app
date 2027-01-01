import type { MutateStructureResponse, StructuralAnimationFrame } from './mutationApi';

export interface StructuralAnimationSequence {
  frames: StructuralAnimationFrame[];
  hasRealIntermediates: boolean;
  protocolNote: string;
  mutationTransitionLabel: string;
}

const DEFAULT_ENDPOINT_NOTE =
  'Structural endpoint comparison only (Wild-Type vs. Final Minimized Mutant). Does not represent a physical molecular dynamics trajectory or folding pathway.';

const DEFAULT_OPENMM_NOTE =
  'Frames show the restrained-minimized Wild-Type structure, initial PDBFixer mutant side-chain placement, and genuine OpenMM L-BFGS restrained local energy-minimization checkpoints on CPU. This is an energy-minimization relaxation sequence, not a physical molecular dynamics trajectory or folding pathway.';

export function buildStructuralAnimationSequence(
  response: MutateStructureResponse
): StructuralAnimationSequence {
  const pos = `${response.residue_number}${response.insertion_code || ''}`;
  const transitionLabel = `${response.wild_type_residue}${pos} → ${response.mutant_residue}${pos}`;

  const backendFrames = Array.isArray(response.animation_frames)
    ? response.animation_frames.filter(
        f => f && typeof f.pdb_text === 'string' && f.pdb_text.includes('ATOM')
      )
    : [];

  if (backendFrames.length >= 2) {
    const normalized = backendFrames.map((f, idx) => ({
      ...f,
      index: idx,
    }));
    const hasRealIntermediates = normalized.length > 2;
    return {
      frames: normalized,
      hasRealIntermediates,
      protocolNote:
        response.animation_protocol_note?.trim() ||
        (hasRealIntermediates ? DEFAULT_OPENMM_NOTE : DEFAULT_ENDPOINT_NOTE),
      mutationTransitionLabel: transitionLabel,
    };
  }

  // Fallback when only endpoint WT and Mutant PDBs are available:
  // Never linearly interpolate coordinates; provide an honest 2-frame endpoint comparison.
  const endpointFrames: StructuralAnimationFrame[] = [
    {
      index: 0,
      label: `Wild-Type (${response.wild_type_residue}${pos})`,
      stage: 'wild_type',
      residue_name: response.wild_type_residue,
      iteration: 0,
      local_clashes: response.clashes.wild_type_after,
      description: `Restrained-minimized wild-type structure (${response.wild_type_residue} at ${response.chain_id}:${pos}).`,
      pdb_text: response.wild_type_pdb,
    },
    {
      index: 1,
      label: `Final Minimized Mutant (${response.mutant_residue}${pos})`,
      stage: 'mutant_final',
      residue_name: response.mutant_residue,
      iteration: response.protocol.minimization_max_iterations,
      local_clashes: response.clashes.mutant_after,
      description: `Final restrained-minimized mutant structure (${response.mutant_residue} at ${response.chain_id}:${pos}).`,
      pdb_text: response.mutant_pdb,
    },
  ];

  return {
    frames: endpointFrames,
    hasRealIntermediates: false,
    protocolNote: DEFAULT_ENDPOINT_NOTE,
    mutationTransitionLabel: transitionLabel,
  };
}

export function clampFrameIndex(index: number, totalFrames: number): number {
  if (totalFrames <= 0) return 0;
  return Math.max(0, Math.min(totalFrames - 1, Math.round(index)));
}

export function computeFrameIndexFromRatio(ratio: number, totalFrames: number): number {
  if (totalFrames <= 1) return 0;
  const clamped = Math.max(0, Math.min(1, ratio));
  return Math.round(clamped * (totalFrames - 1));
}

export function getNextPlaybackFrame(
  currentIndex: number,
  totalFrames: number
): { nextIndex: number; shouldContinue: boolean } {
  if (totalFrames <= 1) return { nextIndex: 0, shouldContinue: false };
  if (currentIndex >= totalFrames - 1) {
    return { nextIndex: totalFrames - 1, shouldContinue: false };
  }
  const nextIndex = currentIndex + 1;
  return {
    nextIndex,
    shouldContinue: nextIndex < totalFrames - 1,
  };
}

/**
 * Builds a single camera-preserving 3Dmol.js HTML document that holds all structural frames
 * and switches frames smoothly without reloading 3Dmol or resetting the user's camera view.
 */
export function buildMultiFrameMutantHTML(
  frames: StructuralAnimationFrame[],
  chainId: string,
  residueNumber: number,
  transitionLabel: string,
  initialFrameIndex: number = 0
): string {
  const safeFrames = frames.map(f => ({
    label: f.label,
    stage: f.stage,
    residue_name: f.residue_name,
    local_clashes: f.local_clashes,
    pdb: f.pdb_text,
  }));
  const payloadJson = JSON.stringify(safeFrames).replace(/<\/script/gi, '<\\/script');
  const safeChain = JSON.stringify(chainId || '');
  const safeTransition = JSON.stringify(transitionLabel);
  const startIdx = clampFrameIndex(initialFrameIndex, frames.length);

  return `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no">
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{background:#020b12;width:100vw;height:100vh;overflow:hidden;font-family:monospace}
  #viewer{width:100%;height:100%}
  #hud{position:absolute;top:8px;left:8px;right:8px;display:flex;justify-content:space-between;align-items:center;gap:8px;pointer-events:none;z-index:10}
  .pill{background:rgba(2,11,18,0.88);border:1px solid #0e3a55;border-radius:8px;padding:6px 10px;font-size:11px;color:#cce8e0}
  .pill-wt{border-color:#00e5c0;color:#00e5c0}
  .pill-mut{border-color:#f9a825;color:#f9a825}
</style>
</head><body>
<div id="hud">
  <div id="hud-mut" class="pill">${transitionLabel}</div>
  <div id="hud-frame" class="pill">Loading…</div>
</div>
<div id="viewer"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/3Dmol/2.1.0/3Dmol-min.js" integrity="sha384-TxfnTy2TY3ms7kc3hVNjePx2ekn5oouyllBzqjsaZMmtran9oNs+yTKd0TY+x0eY" crossorigin="anonymous"></script>
<script>
var FRAMES = ${payloadJson};
var TARGET_CHAIN = ${safeChain};
var TARGET_RESI = ${Number(residueNumber) || 0};
var TRANSITION_LABEL = ${safeTransition};
var viewer = null;
var hasRendered = false;
var currentIdx = ${startIdx};

function showFrame(idx) {
  if (!viewer || !FRAMES.length) return;
  var clamped = Math.max(0, Math.min(FRAMES.length - 1, idx | 0));
  currentIdx = clamped;
  var frame = FRAMES[clamped];
  var savedView = hasRendered ? viewer.getView() : null;

  viewer.removeAllModels();
  viewer.addModel(frame.pdb, "pdb");

  var isWT = frame.stage === "wild_type";
  var hiColor = isWT ? "#00e5c0" : "#f9a825";
  viewer.setStyle({}, {cartoon: {color: "spectrum", opacity: 0.72}});
  if (TARGET_RESI) {
    var sel = TARGET_CHAIN ? {chain: TARGET_CHAIN, resi: TARGET_RESI} : {resi: TARGET_RESI};
    viewer.setStyle(sel, {
      stick: {color: hiColor, radius: 0.30},
      sphere: {color: hiColor, radius: 0.38}
    });
  }

  if (savedView) {
    viewer.setView(savedView);
  } else {
    viewer.zoomTo();
    hasRendered = true;
  }
  viewer.render();

  var mutEl = document.getElementById("hud-mut");
  var frameEl = document.getElementById("hud-frame");
  if (mutEl) {
    mutEl.className = "pill " + (isWT ? "pill-wt" : "pill-mut");
    mutEl.textContent = TRANSITION_LABEL + " · Active: " + frame.residue_name + TARGET_RESI;
  }
  if (frameEl) {
    frameEl.textContent = "Frame " + (clamped + 1) + "/" + FRAMES.length;
  }
}

window.showFrame = showFrame;

function getExpectedParentOrigin() {
  try {
    if (window.parent && window.parent !== window && window.parent.location && window.parent.location.origin && window.parent.location.origin !== "null") {
      return window.parent.location.origin;
    }
  } catch (e) {}
  try {
    if (document.referrer) {
      return new URL(document.referrer).origin;
    }
  } catch (e) {}
  if (window.location && window.location.origin && window.location.origin !== "null") {
    return window.location.origin;
  }
  return null;
}

window.addEventListener("message", function(ev) {
  var expectedOrigin = getExpectedParentOrigin();
  if (!ev || ev.source !== window.parent || !expectedOrigin || ev.origin !== expectedOrigin) return;
  if (ev.data && typeof ev.data === "object" && ev.data.type === "SET_FRAME") {
    showFrame(ev.data.index);
  }
});

window.onload = function() {
  viewer = $3Dmol.createViewer("viewer", {backgroundColor: "#020b12"});
  showFrame(currentIdx);
};
</script></body></html>`;
}
