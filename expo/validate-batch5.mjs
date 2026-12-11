import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve('App.tsx'), 'utf8');

function stripTs(code) {
  return code
    .replace(/\):\s*\{[\s\S]*?\}\s*\{/g, ') {')
    .replace(/\):\s*(MotifHit\[\]|PhyloNode|PDBAtom\[\]|string\[\]|string|number|boolean|any)\s*\{/g, ') {')
    .replace(/:\s*Record<[^>]+>/g, '')
    .replace(/:\s*PhyloEntry\[\]/g, '')
    .replace(/:\s*PhyloNode\[\]/g, '')
    .replace(/:\s*PhyloNode\b/g, '')
    .replace(/:\s*MotifHit\[\]/g, '')
    .replace(/:\s*PDBAtom\[\]/g, '')
    .replace(/:\s*number\[\]\[\]/g, '')
    .replace(/:\s*(string|number|boolean|any)(\[\])?/g, '')
    .replace(/new Set<string>\(\)/g, 'new Set()');
}

const COMP = { A: 'T', T: 'A', G: 'C', C: 'G' };
const cleanSeq = (s) => s.toUpperCase().replace(/[^ATGC]/g, '');

// Extract actual Batch 5 functions from App.tsx (with baseline fallbacks where not yet extracted)
const sumPdbMatch = src.match(/function summarizePDB\([\s\S]*?\n\}(?=\r?\n)/);
const summarizePDB = sumPdbMatch
  ? Function(`"use strict"; ${stripTs(sumPdbMatch[0])}; return summarizePDB;`)()
  : (text) => {
      // Baseline PDBTab counting logic directly mirrored from App.tsx lines 788-794
      const atoms = text.split('\n').filter((l) => l.startsWith('ATOM') || l.startsWith('HETATM'));
      const chains = new Set(atoms.map((l) => l[21])).size;
      const residues = new Set(atoms.map((l) => l.slice(22, 26).trim() + l[21])).size;
      return { chains, residues, atoms: atoms.length, waters: 0, models: 1, hetatmOnly: false };
    };

const iupacMatch = src.match(/const IUPAC_BASES:\s*Record<string,\s*string>\s*=\s*(\{[\s\S]*?\});/);
const findMotifMatch = src.match(/function findMotif\([\s\S]*?\n\}/);
const findMotif = (findMotifMatch && iupacMatch)
  ? Function('IUPAC_BASES', `"use strict"; ${stripTs(findMotifMatch[0])}; return findMotif;`)(Function(`"use strict"; return (${iupacMatch[1]});`)())
  : (seq, pattern, allowMM = false) => {
      // Baseline inline findMotif from MotifTab lines 1557-1566
      const hits = [];
      const s = seq.toUpperCase(), p = pattern.toUpperCase();
      for (let i = 0; i <= s.length - p.length; i++) {
        const sub = s.slice(i, i + p.length);
        if (sub === p) hits.push({ position: i + 1, match: sub });
        else if (allowMM && p.length >= 6) {
          let mm = 0;
          for (let k = 0; k < p.length; k++) if (sub[k] !== p[k]) mm++;
          if (mm === 1) hits.push({ position: i + 1, match: sub, frame: '1MM' });
        }
      }
      return hits;
    };

const hammingMatch = src.match(/function hammingDistance\([\s\S]*?\n\}/);
const upgmaMatch = src.match(/function buildUPGMA\([\s\S]*?\n\}/);
const newickMatch = src.match(/function toNewick\([\s\S]*?\n\}/);
const cleanAlignedMatch = src.match(/const cleanAlignedSeq\s*=[^;]+;/);

const cleanAlignedSeq = cleanAlignedMatch
  ? Function(`"use strict"; ${stripTs(cleanAlignedMatch[0])}; return cleanAlignedSeq;`)()
  : cleanSeq;
const hammingDistance = Function(`"use strict"; ${stripTs(hammingMatch[0])}; return hammingDistance;`)();
const buildUPGMA = Function('hammingDistance', 'cleanSeq', 'cleanAlignedSeq', `"use strict"; ${stripTs(upgmaMatch[0])}; return buildUPGMA;`)(hammingDistance, cleanSeq, cleanAlignedSeq);
const toNewick = newickMatch
  ? Function(`"use strict"; ${stripTs(newickMatch[0])}; return toNewick;`)()
  : null;

let passed = 0;
let failed = 0;
function assert(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`PASS | ${name}${detail ? ' — ' + detail : ''}`);
  } else {
    failed++;
    console.log(`FAIL | ${name}${detail ? ' — ' + detail : ''}`);
  }
}

function pdbLine(rec, serial, name, altLoc, resName, chain, resSeq, x, y, z) {
  return (
    rec.padEnd(6) +
    String(serial).padStart(5) + ' ' +
    name.padEnd(4) +
    (altLoc || ' ') +
    resName.padStart(3) + ' ' +
    (chain || ' ') +
    String(resSeq).padStart(4) + '    ' +
    x.toFixed(3).padStart(8) +
    y.toFixed(3).padStart(8) +
    z.toFixed(3).padStart(8) +
    '  1.00 20.00           C'
  );
}

console.log('=== 1. 3D PDB VIEWER ===');
const complexPDB = [
  'MODEL        1',
  pdbLine('ATOM', 1, 'CA', ' ', 'ALA', 'A', 10, -12.345, 4.567, -0.123),
  pdbLine('ATOM', 2, 'CB', 'A', 'ALA', 'A', 10, -11.000, 5.000, -1.000),
  pdbLine('ATOM', 3, 'CB', 'B', 'ALA', 'A', 10, -11.100, 5.100, -1.100), // altLoc B (should not double count atom)
  pdbLine('ATOM', 4, 'CA', ' ', 'GLY', 'A', 25, 1.000, 2.000, 3.000),   // non-contiguous resSeq
  pdbLine('ATOM', 5, 'CA', ' ', 'TRP', 'B', 10, 5.000, -6.000, 7.000),  // chain B
  pdbLine('HETATM', 6, 'C1', ' ', 'LIG', 'A', 101, 2.000, 2.000, 2.000), // ligand HETATM
  pdbLine('HETATM', 7, 'O ', ' ', 'HOH', 'A', 201, 8.000, 8.000, 8.000), // water (must NOT inflate residue count)
  pdbLine('HETATM', 8, 'O ', ' ', 'HOH', 'A', 202, 9.000, 9.000, 9.000), // water 2
  'ATOM      9  CA  VAL A  30     BAD     BAD     BAD',                  // malformed coords (must NOT be counted)
  'ENDMDL',
  'MODEL        2',
  pdbLine('ATOM', 10, 'CA', ' ', 'ALA', 'A', 10, -12.345, 4.567, -0.123), // model 2 (must NOT double count)
  'ENDMDL',
].join('\n');

const pSum = summarizePDB(complexPDB);
assert('Valid multi-chain PDB: 2 chains, 3 protein residues (waters/HETATM excluded from residue count)',
  pSum.chains === 2 && pSum.residues === 3,
  JSON.stringify(pSum));
assert('Valid atoms exclude malformed coords, altLoc B, waters, and MODEL 2 (expected 5 non-water atoms)',
  pSum.atoms === 5 && pSum.waters === 2,
  `atoms=${pSum.atoms} waters=${pSum.waters}`);

const hetOnlyPDB = [
  pdbLine('HETATM', 1, 'C1', ' ', 'LIG', 'A', 1, 1.0, 2.0, 3.0),
  pdbLine('HETATM', 2, 'O1', ' ', 'LIG', 'A', 1, 2.0, 2.0, 3.0),
].join('\n');
const pHet = summarizePDB(hetOnlyPDB);
assert('HETATM-only PDB parsed cleanly (atoms=2, protein residues=0)',
  pHet.atoms === 2 && pHet.residues === 0,
  JSON.stringify(pHet));

assert('Empty/malformed PDB returns 0 atoms', summarizePDB('ATOM bad line only\n').atoms === 0);

// Large PDB (1000 residues)
const largeLines = [];
for (let i = 1; i <= 1000; i++) largeLines.push(pdbLine('ATOM', i, 'CA', ' ', 'ALA', 'A', i, i * 0.1, -i * 0.2, i * 0.3));
const pLarge = summarizePDB(largeLines.join('\n'));
assert('Large PDB (1000 residues, negative coords) parsed accurately',
  pLarge.residues === 1000 && pLarge.atoms === 1000 && pLarge.chains === 1,
  JSON.stringify(pLarge));

// Viewer remounts cleanly on repeated file uploads (key includes fileName or pdbText identity)
const pdbKeyIncludesFile = /key=\{`\$\{fileName\}-\$\{style\}-\$\{colorScheme\}`\}/.test(src);
assert('PDBTab viewer key includes fileName for clean remount on repeated uploads', pdbKeyIncludesFile,
  pdbKeyIncludesFile ? 'key includes fileName' : 'BUG: key is only style-colorScheme');

console.log('\n=== 2. MOTIF FINDER ===');
assert('Exact match at start & end (TATAAA...TATAAA)',
  JSON.stringify(findMotif('TATAAAGGCTATAAA', 'TATAAA', false).map((h) => h.position)) === '[1,10]',
  JSON.stringify(findMotif('TATAAAGGCTATAAA', 'TATAAA', false)));
assert('Overlapping matches not skipped (ATATAT for ATAT -> pos 1,3)',
  JSON.stringify(findMotif('ATATAT', 'ATAT', false).map((h) => h.position)) === '[1,3]',
  JSON.stringify(findMotif('ATATAT', 'ATAT', false)));
assert('No matches returns []', findMotif('GGGGGGGG', 'TATAAA', false).length === 0);
assert('Lowercase input normalized', findMotif('tataaa', 'TATAAA', false).length === 1);

// IUPAC ambiguity tests (all 11 degenerate codes: R,Y,S,W,K,M,B,D,H,V,N)
const iupacTests = [
  ['R (A/G)', 'AGTC', 'R', [1, 2]],
  ['Y (C/T)', 'AGTC', 'Y', [3, 4]],
  ['S (G/C)', 'AGTC', 'S', [2, 4]],
  ['W (A/T)', 'AGTC', 'W', [1, 3]],
  ['K (G/T)', 'AGTC', 'K', [2, 3]],
  ['M (A/C)', 'AGTC', 'M', [1, 4]],
  ['B (C/G/T)', 'AGTC', 'B', [2, 3, 4]],
  ['D (A/G/T)', 'AGTC', 'D', [1, 2, 3]],
  ['H (A/C/T)', 'AGTC', 'H', [1, 3, 4]],
  ['V (A/C/G)', 'AGTC', 'V', [1, 2, 4]],
  ['N (any)', 'AGTC', 'N', [1, 2, 3, 4]],
];
const iupacFailed = [];
for (const [label, seq, pat, expPos] of iupacTests) {
  const got = findMotif(seq, pat, false).map((h) => h.position);
  if (JSON.stringify(got) !== JSON.stringify(expPos)) iupacFailed.push(`${label}: got ${JSON.stringify(got)}`);
}
assert('All 11 IUPAC ambiguity codes (R,Y,S,W,K,M,B,D,H,V,N) match exact base sets',
  iupacFailed.length === 0,
  iupacFailed.length ? iupacFailed.slice(0, 3).join('; ') : '11/11 exact');

// Multi-IUPAC motif (e.g. TATAWR matches TATAAA & TATATG)
const multiIupac = findMotif('CCCTATAAAGGGTATATGCCC', 'TATAWR', false).map((h) => h.position);
assert('Multi-IUPAC motif (TATAWR matches TATAAA@4 and TATATG@13)',
  JSON.stringify(multiIupac) === '[4,13]',
  JSON.stringify(multiIupac));

// Reverse-complement strand match (TATAAA on - strand corresponds to TTTATA on + strand)
const rcSeq = 'CCCTTTATAGGG'.split('').map((b) => COMP[b]).join('').split('').reverse().join('');
const rcHits = findMotif(rcSeq, 'TATAAA', false);
assert('Reverse-complement strand match (TTTATA -> TATAAA on - strand)',
  rcHits.length === 1 && rcHits[0].position === 4,
  JSON.stringify(rcHits));

// MotifTab validates invalid DNA chars before searching (does not silently strip)
const motifRejectsInvalid = /if\(!validate\(t\)\)\{setErr\('Only A, T, G, C'\);return;\}/.test(src);
assert('MotifTab rejects invalid DNA characters on submit', motifRejectsInvalid,
  motifRejectsInvalid ? 'rejects invalid chars' : 'BUG: silently strips invalid chars on Search');

console.log('\n=== 3. PHYLOGENETIC TREE ===');
assert('Identical sequences distance = 0', hammingDistance('ATGCGA', 'ATGCGA') === 0);
assert('1 substitution in 6bp -> distance = 1/6', Math.abs(hammingDistance('ATGCGA', 'ATGTGA') - 1 / 6) < 1e-9);
assert('Aligned sequences with gap (A-GC vs ATGC -> 0.25)', Math.abs(hammingDistance('A-GC', 'ATGC') - 0.25) < 1e-9);

// Unequal length sequences MUST throw/fail (not silently truncate!)
let unequalRejected = false;
try {
  hammingDistance('ATGC', 'ATGCGA');
} catch {
  unequalRejected = true;
}
assert('Unequal-length unaligned sequences rejected (not silently truncated)', unequalRejected,
  unequalRejected ? 'throws on length mismatch' : 'BUG: silently truncates to Math.min(a.length, b.length)');

// 3-sequence UPGMA with independently calculated pairwise distances:
// A = AAAAAA, B = AAAAAT (d(A,B)=1/6), C = TTTTTT (d(A,C)=6/6=1, d(B,C)=5/6)
// Step 1: merge (A,B) at height = (1/6)/2 = 1/12 = 0.0833
// Step 2: avg d((A,B), C) = (1 + 5/6)/2 = 11/12; root height = 11/24 = 0.4583
// Branch lengths: A: 0.0833, B: 0.0833, (A,B): 0.4583 - 0.0833 = 0.3750, C: 0.4583
const t3 = buildUPGMA([
  { id: 'A', sequence: 'AAAAAA' },
  { id: 'B', sequence: 'AAAAAT' },
  { id: 'C', sequence: 'TTTTTT' },
]);
assert('3-sequence UPGMA exact heights (AB=1/12, root=11/24)',
  Math.abs(t3.distance - 11 / 24) < 1e-6 && Math.abs(t3.left.distance - 1 / 12) < 1e-6,
  `root=${t3.distance.toFixed(4)} (exp ${(11 / 24).toFixed(4)}), left=${t3.left?.distance?.toFixed(4)} (exp ${(1 / 12).toFixed(4)})`);

// 4-sequence UPGMA:
// A=AAAA, B=AAAT (d=0.25), C=CCCC, D=CCCG (d=0.25); all cross-pairs d=1.0
// Merges (A,B) at h=0.125, (C,D) at h=0.125, root at h=0.500
const t4 = buildUPGMA([
  { id: 'A', sequence: 'AAAA' },
  { id: 'B', sequence: 'AAAT' },
  { id: 'C', sequence: 'CCCC' },
  { id: 'D', sequence: 'CCCG' },
]);
assert('4-sequence UPGMA exact symmetric clustering (h1=0.125, h2=0.125, root=0.500)',
  Math.abs(t4.distance - 0.5) < 1e-6 && Math.abs(t4.left.distance - 0.125) < 1e-6 && Math.abs(t4.right.distance - 0.125) < 1e-6,
  `root=${t4.distance} left=${t4.left?.distance} right=${t4.right?.distance}`);

// Zero-distance cluster (identical A & B)
const tZero = buildUPGMA([
  { id: 'A', sequence: 'ATGC' },
  { id: 'B', sequence: 'ATGC' },
  { id: 'C', sequence: 'TTTT' },
]);
assert('Zero-distance cluster (A,B identical -> h=0)',
  tZero.left.distance === 0 && Math.abs(tZero.distance - 0.375) < 1e-6,
  `ab=${tZero.left?.distance} root=${tZero.distance}`);

// Duplicate names rejected in buildUPGMA
let dupRejected = false;
try {
  buildUPGMA([{ id: 'Sp1', sequence: 'ATGC' }, { id: 'Sp1', sequence: 'ATGT' }]);
} catch {
  dupRejected = true;
}
assert('Duplicate sequence names rejected', dupRejected,
  dupRejected ? 'throws on duplicate IDs' : 'BUG: allows duplicate taxon IDs');

// Real Newick output with branch lengths
if (toNewick) {
  const nwk = toNewick(t3);
  const validNwk = /^\(.*\);$/.test(nwk) && nwk.includes(':0.0833') && nwk.includes(':0.3750') && nwk.includes(':0.4583');
  assert('Valid Newick syntax with exact UPGMA branch lengths', validNwk, nwk);
} else {
  assert('Valid Newick syntax with exact UPGMA branch lengths', false,
    'BUG: no toNewick() — UI mislabels ASCII tree as "ASCII NEWICK REPRESENTATION"');
}

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
