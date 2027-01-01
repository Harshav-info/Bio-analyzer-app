import type { DockingBox } from './dockingApi';

/**
 * Pure 3D rigid-body math (intrinsic XYZ Euler angles -> proper SO(3) rotation matrix).
 * Preserves bond lengths, bond angles, dihedrals, and stereochemistry with zero drift.
 */
export function eulerXYZToMatrix(rxDeg: number, ryDeg: number, rzDeg: number): number[][] {
  const rx = (rxDeg * Math.PI) / 180;
  const ry = (ryDeg * Math.PI) / 180;
  const rz = (rzDeg * Math.PI) / 180;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);

  return [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx],
  ];
}

export function applyRigidTransformToCoords(
  coords: Array<[number, number, number]>,
  translation: [number, number, number],
  eulerDeg: [number, number, number]
): Array<[number, number, number]> {
  if (coords.length === 0) return [];
  const R = eulerXYZToMatrix(eulerDeg[0], eulerDeg[1], eulerDeg[2]);
  let cx = 0, cy = 0, cz = 0;
  for (const [x, y, z] of coords) {
    cx += x; cy += y; cz += z;
  }
  cx /= coords.length;
  cy /= coords.length;
  cz /= coords.length;

  const [tx, ty, tz] = translation;
  return coords.map(([x, y, z]) => {
    const dx = x - cx, dy = y - cy, dz = z - cz;
    return [
      R[0][0] * dx + R[0][1] * dy + R[0][2] * dz + cx + tx,
      R[1][0] * dx + R[1][1] * dy + R[1][2] * dz + cy + ty,
      R[2][0] * dx + R[2][1] * dy + R[2][2] * dz + cz + tz,
    ];
  });
}

/**
 * Builds a single camera-preserving interactive 3Dmol.js HTML document for Phase 5F Docking:
 * - Stationary protein cartoon
 * - Wireframe Vina docking box
 * - Independently updatable ligand model (PDBQT or SDF) without reloading 3Dmol or resetting camera
 * - Two strict interaction modes:
 *     - 'orbit': normal 3Dmol camera orbit/zoom; ligand stays fixed
 *     - 'drag': overlay captures pointer/touch drag so camera NEVER moves, converting screen dx/dy
 *               into camera-aligned 3D world translation deltas posted back to React Native.
 */
export function buildInteractiveDockingHTML(
  proteinPdb: string,
  initialLigandText: string,
  initialLigandFormat: 'pdbqt' | 'sdf' | 'pdb' | 'mol2',
  box: DockingBox | null
): string {
  const safeProt = JSON.stringify(proteinPdb).replace(/<\/script/gi, '<\\/script');
  const safeLig = JSON.stringify(initialLigandText).replace(/<\/script/gi, '<\\/script');
  const safeFmt = JSON.stringify(initialLigandFormat === 'pdbqt' ? 'pdb' : initialLigandFormat);
  const safeBox = JSON.stringify(box);

  return `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no">
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{background:#020b12;width:100vw;height:100vh;overflow:hidden;font-family:monospace;user-select:none;-webkit-user-select:none}
  #viewer{width:100%;height:100%;position:relative}
  #dragOverlay{position:absolute;inset:0;z-index:8;display:none;cursor:grab;touch-action:none}
  #dragOverlay.active{display:block}
  #dragOverlay.grabbing{cursor:grabbing}
  #hud{position:absolute;top:8px;left:8px;right:8px;display:flex;justify-content:space-between;align-items:center;pointer-events:none;z-index:10;gap:6px}
  .pill{background:rgba(2,11,18,0.88);border:1px solid #0e3a55;border-radius:8px;padding:5px 9px;font-size:10px;color:#cce8e0}
  .pill-drag{border-color:#f9a825;color:#f9a825}
  .pill-orbit{border-color:#00e5c0;color:#00e5c0}
</style>
</head><body>
<div id="hud">
  <div id="hudMode" class="pill pill-orbit">CAMERA ORBIT</div>
  <div id="hudStatus" class="pill">Ready</div>
</div>
<div id="viewer"></div>
<div id="dragOverlay"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/3Dmol/2.1.0/3Dmol-min.js" integrity="sha384-TxfnTy2TY3ms7kc3hVNjePx2ekn5oouyllBzqjsaZMmtran9oNs+yTKd0TY+x0eY" crossorigin="anonymous"></script>
<script>
var PROT_PDB = ${safeProt};
var INIT_LIG = ${safeLig};
var INIT_FMT = ${safeFmt};
var CURRENT_BOX = ${safeBox};

var viewer = null;
var protModel = null;
var ligModel = null;
var boxShape = null;
var mode = 'orbit';
var lastPtr = null;

function postToHost(obj) {
  try {
    if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
      window.ReactNativeWebView.postMessage(JSON.stringify(obj));
    } else if (window.parent && window.parent !== window) {
      var targetOrigin = (window.location && window.location.origin && window.location.origin !== 'null')
        ? window.location.origin
        : null;
      if (targetOrigin) {
        window.parent.postMessage(obj, targetOrigin);
      }
    }
  } catch (e) {}
}

function drawBox(box) {
  if (!viewer) return;
  if (boxShape) {
    try { viewer.removeShape(boxShape); } catch (e) {}
    boxShape = null;
  }
  if (!box || !box.center || !box.size) return;
  boxShape = viewer.addBox({
    center: { x: box.center[0], y: box.center[1], z: box.center[2] },
    dimensions: { w: box.size[0], h: box.size[1], d: box.size[2] },
    color: '#00e5c0',
    opacity: 0.25,
    wireframe: true
  });
}

function renderLigand(ligText, fmt, highlightColor) {
  if (!viewer || !ligText) return;
  if (lastPtr) return; // Do not snap backwards while user is actively dragging
  var savedView = viewer.getView();
  if (ligModel) {
    try { viewer.removeModel(ligModel); } catch (e) {}
    ligModel = null;
  }
  var molFmt = (fmt === 'pdbqt') ? 'pdb' : (fmt || 'pdb');
  ligModel = viewer.addModel(ligText, molFmt);
  var style = highlightColor
    ? { stick: { color: highlightColor, radius: 0.24 }, sphere: { color: highlightColor, radius: 0.30 } }
    : { stick: { colorscheme: 'elementColors', radius: 0.24 } };
  viewer.setStyle({ model: ligModel.getID() }, style);
  if (savedView) viewer.setView(savedView);
  viewer.render();
}

function translateLigandLocally(dx, dy, dz) {
  if (!viewer || !ligModel) return;
  var atoms = ligModel.selectedAtoms({});
  for (var i = 0; i < atoms.length; i++) {
    atoms[i].x += dx;
    atoms[i].y += dy;
    atoms[i].z += dz;
  }
  viewer.setStyle({ model: ligModel.getID() }, { stick: { colorscheme: 'elementColors', radius: 0.24 } });
  viewer.render();
}

function setMode(nextMode) {
  mode = (nextMode === 'drag') ? 'drag' : 'orbit';
  var ov = document.getElementById('dragOverlay');
  var hud = document.getElementById('hudMode');
  if (mode === 'drag') {
    ov.classList.add('active');
    hud.className = 'pill pill-drag';
    hud.textContent = 'DRAG LIGAND (CAMERA LOCKED)';
  } else {
    ov.classList.remove('active');
    ov.classList.remove('grabbing');
    hud.className = 'pill pill-orbit';
    hud.textContent = 'CAMERA ORBIT';
  }
}

// Convert screen (dx, dy) pixels into camera-aligned 3D world translation using 3Dmol view quaternion
function screenDeltaToWorld(dxPx, dyPx) {
  var scale = 0.045;
  var view = viewer ? viewer.getView() : null;
  if (!view || view.length < 8) {
    return [dxPx * scale, -dyPx * scale, 0];
  }
  var qx = view[4], qy = view[5], qz = view[6], qw = view[7];
  // Inverse quaternion rotates camera basis vectors (right=[1,0,0], up=[0,1,0]) into world space
  function rotByInvQ(vx, vy, vz) {
    var ix = -qx, iy = -qy, iz = -qz, iw = qw;
    var tx = 2 * (iy * vz - iz * vy);
    var ty = 2 * (iz * vx - ix * vz);
    var tz = 2 * (ix * vy - iy * vx);
    return [
      vx + iw * tx + (iy * tz - iz * ty),
      vy + iw * ty + (iz * tx - ix * tz),
      vz + iw * tz + (ix * ty - iy * tx)
    ];
  }
  var right = rotByInvQ(1, 0, 0);
  var up = rotByInvQ(0, 1, 0);
  var sx = dxPx * scale;
  var sy = -dyPx * scale;
  return [
    right[0] * sx + up[0] * sy,
    right[1] * sx + up[1] * sy,
    right[2] * sx + up[2] * sy
  ];
}

function handleDockingCommand(cmd) {
  if (!cmd || !viewer) return;
  if (cmd.action === 'SET_MODE') {
    setMode(cmd.mode);
  } else if (cmd.action === 'UPDATE_LIGAND') {
    renderLigand(cmd.ligandText, cmd.format || 'pdbqt', cmd.highlightColor || null);
    if (cmd.statusLabel) {
      document.getElementById('hudStatus').textContent = cmd.statusLabel;
    }
  } else if (cmd.action === 'UPDATE_BOX') {
    CURRENT_BOX = cmd.box;
    var saved = viewer.getView();
    drawBox(CURRENT_BOX);
    if (saved) viewer.setView(saved);
    viewer.render();
  } else if (cmd.action === 'RESET_CAMERA') {
    viewer.zoomTo(ligModel ? { model: ligModel.getID() } : {});
    viewer.render();
  }
}

window.handleDockingCommand = handleDockingCommand;
window.addEventListener('message', function(ev) {
  if (!ev || ev.source !== window.parent || ev.origin !== window.location.origin) return;
  if (ev.data && typeof ev.data === 'object' && ev.data.type === 'DOCKING_CMD') {
    handleDockingCommand(ev.data);
  }
});

window.onload = function() {
  viewer = $3Dmol.createViewer('viewer', { backgroundColor: '#020b12' });
  protModel = viewer.addModel(PROT_PDB, 'pdb');
  viewer.setStyle({ model: protModel.getID() }, { cartoon: { color: 'spectrum', opacity: 0.80 } });
  drawBox(CURRENT_BOX);
  if (INIT_LIG) {
    ligModel = viewer.addModel(INIT_LIG, INIT_FMT);
    viewer.setStyle({ model: ligModel.getID() }, { stick: { colorscheme: 'elementColors', radius: 0.24 } });
  }
  viewer.zoomTo(ligModel ? { model: ligModel.getID() } : {});
  viewer.render();

  var ov = document.getElementById('dragOverlay');
  var accum = [0, 0, 0];
  var lastFlush = 0;

  function flushDelta(isEnd) {
    var dx = accum[0], dy = accum[1], dz = accum[2];
    accum = [0, 0, 0];
    lastFlush = Date.now();
    if (isEnd) {
      postToHost({ type: 'LIGAND_DRAG_END', dx: dx, dy: dy, dz: dz });
    } else if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4 || Math.abs(dz) > 1e-4) {
      postToHost({ type: 'LIGAND_DRAG_DELTA', dx: dx, dy: dy, dz: dz, dragging: true });
    }
  }

  function startDrag(x, y) {
    lastPtr = { x: x, y: y };
    accum = [0, 0, 0];
    lastFlush = Date.now();
    ov.classList.add('grabbing');
  }
  function moveDrag(x, y) {
    if (!lastPtr) return;
    var dx = x - lastPtr.x;
    var dy = y - lastPtr.y;
    lastPtr = { x: x, y: y };
    if (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25) return;
    var w = screenDeltaToWorld(dx, dy);
    // Smooth 60-FPS local visual translation (rigid-body uniform shift; protein & camera stay fixed)
    translateLigandLocally(w[0], w[1], w[2]);
    accum[0] += w[0];
    accum[1] += w[1];
    accum[2] += w[2];
    if (Date.now() - lastFlush >= 140) {
      flushDelta(false);
    }
  }
  function endDrag() {
    if (!lastPtr) return;
    lastPtr = null;
    ov.classList.remove('grabbing');
    flushDelta(true);
  }

  ov.addEventListener('mousedown', function(e) { e.preventDefault(); startDrag(e.clientX, e.clientY); });
  window.addEventListener('mousemove', function(e) { if (mode === 'drag' && lastPtr) { e.preventDefault(); moveDrag(e.clientX, e.clientY); } });
  window.addEventListener('mouseup', function() { if (mode === 'drag') endDrag(); });

  ov.addEventListener('touchstart', function(e) { if (e.touches[0]) { e.preventDefault(); startDrag(e.touches[0].clientX, e.touches[0].clientY); } }, { passive: false });
  ov.addEventListener('touchmove', function(e) { if (e.touches[0]) { e.preventDefault(); moveDrag(e.touches[0].clientX, e.touches[0].clientY); } }, { passive: false });
  ov.addEventListener('touchend', function() { endDrag(); }, { passive: true });
};
</script></body></html>`;
}
