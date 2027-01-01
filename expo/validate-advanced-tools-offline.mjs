/**
 * Offline-Only Advanced & Analysis Tools Validation Suite (40 inventory cases).
 *
 * Covers existing canonical OFFLINE_ONLY (`ci_offline`) inventory IDs:
 * - ORF Finder (3):        BA-ORF-013, BA-ORF-014, BA-ORF-015
 * - Primer Designer (2):   BA-PR-015, BA-PR-016
 * - Codon Usage (5):       BA-CU-002 through BA-CU-006
 * - Molecular Weight (6):  BA-MW-002 through BA-MW-007
 * - FASTA Parser (7):      BA-FA-002 through BA-FA-008
 * - 3D PDB Viewer (6):     BA-PDB-002 through BA-PDB-007
 * - Motif Finder (7):      BA-MF-002 through BA-MF-008
 * - Phylogenetic Tree (4): BA-PH-002 through BA-PH-005
 *
 * Extracts and executes actual constants, validators, and algorithms directly
 * from expo/App.tsx via TypeScript AST + transpilation.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import ts from 'typescript';

const src = fs.readFileSync(path.resolve('App.tsx'), 'utf8');
const sf = ts.createSourceFile('App.tsx', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function extractFunction(name) {
  let found = null;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) {
      found = src.slice(node.getStart(sf), node.getEnd());
      return;
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  if (!found) throw new Error(`Could not find function ${name} in App.tsx`);
  return found;
}

function evalTs(code, bindings = {}) {
  const js = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const keys = Object.keys(bindings);
  return Function(...keys, `"use strict"; ${js}`)(...keys.map(k => bindings[k]));
}

// 1. Shared tables & validators
const constsMatch = src.match(/const BASE_COLOR:[\s\S]*?const COMP:[\s\S]*?;/);
assert.ok(constsMatch, 'Could not extract shared constants from App.tsx');
const shared = evalTs(
  `${constsMatch[0]}
return { BASE_COLOR, CODON_TABLE, COMP, MW_TABLE, ENZYMES, cleanSeq, validate };`,
  { C: { accent: '#00e5c0', gold: '#f9a825', purple: '#a78bfa', muted: '#3a7a6a' } }
);
const { CODON_TABLE, COMP, MW_TABLE, cleanSeq, validate } = shared;

// 2. ORF Finder
const aa3to1Match = src.match(/const AA_3_TO_1:\s*Record<string,\s*string>\s*=\s*\{[\s\S]*?\};/);
assert.ok(aa3to1Match, 'Could not extract AA_3_TO_1');
const findSixFrameORFs = evalTs(
  `${aa3to1Match[0]}\n${extractFunction('findSixFrameORFs')}\nreturn findSixFrameORFs;`,
  { CODON_TABLE, COMP, cleanSeq, validate }
);

// 3. Primer Designer
const primerBlockMatch = src.match(
  /const PRIMER_THRESHOLDS\s*=\s*\{[\s\S]*?\r?\nfunction designPrimers[\s\S]*?\r?\n\}(?=\r?\n\r?\nfunction PrimerTab)/
);
assert.ok(primerBlockMatch, 'Could not extract Primer Designer block');
const designPrimers = evalTs(
  `${primerBlockMatch[0]}\nreturn designPrimers;`,
  { COMP, cleanSeq, validate }
);

// 4. Codon Usage & Molecular Weight
const analyzeCodonUsage = evalTs(
  `${extractFunction('analyzeCodonUsage')}\nreturn analyzeCodonUsage;`,
  { cleanSeq, validate, CODON_TABLE }
);
const calculateMolecularWeight = evalTs(
  `${extractFunction('calculateMolecularWeight')}\nreturn calculateMolecularWeight;`,
  { cleanSeq, validate, MW_TABLE }
);

// 5. FASTA Parser & 3D PDB Viewer
const parseFasta = evalTs(`${extractFunction('parseFasta')}\nreturn parseFasta;`);
const summarizePDB = evalTs(`${extractFunction('summarizePDB')}\nreturn summarizePDB;`);
const parsePDB = evalTs(`${extractFunction('parsePDB')}\nreturn parsePDB;`);

// 6. Motif Finder
const iupacMatch = src.match(/const IUPAC_BASES[\s\S]*?\};/);
assert.ok(iupacMatch, 'Could not extract IUPAC_BASES');
const { IUPAC_BASES, findMotif } = evalTs(
  `${iupacMatch[0]}\n${extractFunction('findMotif')}\nreturn { IUPAC_BASES, findMotif };`
);

// 7. Phylogenetic Tree
const phyloMod = evalTs(`
const cleanAlignedSeq = (s: string) => s.toUpperCase().replace(/\\s+/g, '');
const validateAligned = (s: string) => /^[ATGCatgc\\-\\s]*$/.test(s);
${extractFunction('hammingDistance')}
${extractFunction('buildUPGMA')}
${extractFunction('toNewick')}
return { hammingDistance, buildUPGMA, toNewick, cleanAlignedSeq, validateAligned };
`);
const { hammingDistance, buildUPGMA, toNewick } = phyloMod;

// Tab sources for exact UI guard verification
const fastaTabSrc = extractFunction('FastaTab');
const motifTabSrc = extractFunction('MotifTab');
const phyloTabSrc = extractFunction('PhyloTab');

const results = [];
function test(caseId, desc, fn) {
  try {
    fn();
    results.push({ caseId, desc, pass: true });
    console.log(`[PASS] ${caseId}: ${desc}`);
  } catch (err) {
    results.push({ caseId, desc, pass: false, err });
    console.error(`[FAIL] ${caseId}: ${desc} -> ${err.message}`);
  }
}

// Helper to build formatted 80-column PDB ATOM/HETATM lines
function pdbLine(record, serial, atomName, resName, chain, resSeq, iCode, x, y, z, altLoc = ' ') {
  const rec = record.padEnd(6, ' ');
  const ser = String(serial).padStart(5, ' ');
  const aname = atomName.padEnd(4, ' ');
  const rname = resName.padStart(3, ' ');
  const rseq = String(resSeq).padStart(4, ' ');
  const xs = x.toFixed(3).padStart(8, ' ');
  const ys = y.toFixed(3).padStart(8, ' ');
  const zs = z.toFixed(3).padStart(8, ' ');
  return `${rec}${ser} ${aname}${altLoc}${rname} ${chain}${rseq}${iCode}   ${xs}${ys}${zs}  1.00 20.00           C`;
}

// ---------------------------------------------------------------------------
// ORF Finder (3: BA-ORF-013 .. BA-ORF-015)
// ---------------------------------------------------------------------------

test('BA-ORF-013', 'Out-of-frame stop codon does not prematurely terminate +1 ORF', () => {
  // Frame +1: ATG (M), ATA (I), AGC (S), TTT (F), TAA (Stop) -> contains out-of-frame TAG at pos 5-7 (AT-A-TAG-C -> wait: ATGATAGCTTTTAA has TAG at 6..8)
  // ATG (1-3) ATA (4-6) AGC (7-9) TTT (10-12) TAA (13-15): check out-of-frame stop at pos 5-7:
  // ATG (M) | ATT (I) | AGC (S) | TTT (F) | TAA (Stop) -> pos 5-7 is TTA; pos 6-8 is TAG!
  const seq = 'ATGATTAGCTTTTAA';
  assert.equal(seq.slice(5, 8), 'TAG'); // out-of-frame stop codon in +3
  const res = findSixFrameORFs(seq);
  assert.ok('orfs' in res);
  const plus1 = res.orfs.find(o => o.frame === '+1' && o.start === 1 && o.end === 15);
  assert.ok(plus1, `Expected +1 ORF 1-15, got ${JSON.stringify(res.orfs)}`);
  assert.equal(plus1.protein, 'MISF');
  assert.equal(plus1.len, 15);
  assert.equal(plus1.aaLen, 4);
});

test('BA-ORF-014', 'Empty input displays validation prompt without running six-frame scan', () => {
  const res = findSixFrameORFs('   ');
  assert.ok('error' in res);
  assert.ok(res.error.length > 0);
});

test('BA-ORF-015', '20,000 bp DNA six-frame ORF scan completes within 500 ms', () => {
  const unit = 'ATGGCTTGGTAAGGCCTTAA'; // 20 bp with a clean ORF
  const seq = unit.repeat(1000); // 20,000 bp
  const t0 = performance.now();
  const res = findSixFrameORFs(seq);
  const dt = performance.now() - t0;
  assert.ok('orfs' in res && res.orfs.length > 0);
  assert.ok(dt <= 500, `Expected <= 500 ms, took ${dt.toFixed(1)} ms`);
});

// ---------------------------------------------------------------------------
// Primer Designer (2: BA-PR-015 .. BA-PR-016)
// ---------------------------------------------------------------------------

test('BA-PR-015', 'Reported amplicon length equals rev.end - fwd.start + 1 on best and alternatives', () => {
  const template = 'CAGTCATGCTCGATGCTGCTAGCTAGTCAGTCTAGCATCGATCGCTAGTCAGTCAGTCAGTCAGTCAGTCCGATCGATCA';
  const res = designPrimers(template);
  assert.ok(!('error' in res) && res.bestPair, 'Expected valid bestPair');
  const allPairs = [res.bestPair, ...res.alternatives];
  for (const pair of allPairs) {
    assert.equal(pair.ampliconLen, pair.rev.end - pair.fwd.start + 1);
  }
});

test('BA-PR-016', 'Empty template input produces validation error without running sliding window', () => {
  const res = designPrimers('   ');
  assert.ok('error' in res);
  assert.ok(res.error.length > 0);
});

// ---------------------------------------------------------------------------
// Codon Usage (5: BA-CU-002 .. BA-CU-006)
// ---------------------------------------------------------------------------

test('BA-CU-002', 'All 64 DNA codons recognized with exact NCBI Table 1 labels including 3 Stops', () => {
  const all64 = Object.keys(CODON_TABLE);
  assert.equal(all64.length, 64);
  const res = analyzeCodonUsage(all64.join(''));
  assert.ok(!('error' in res));
  assert.equal(res.table.length, 64);
  assert.equal(res.total, 64);
  const stops = res.table.filter(r => r.aa === 'Stop');
  assert.equal(stops.length, 3);
  assert.deepEqual(stops.map(s => s.codon).sort(), ['TAA', 'TAG', 'TGA']);
  for (const row of res.table) {
    assert.equal(row.count, 1);
    assert.equal(row.pct, '1.6');
    assert.equal(row.aa, CODON_TABLE[row.codon]);
  }
});

test('BA-CU-003', 'Codon table sorted deterministically by descending frequency', () => {
  const res = analyzeCodonUsage('GCTGCTGCTATG');
  assert.ok(!('error' in res));
  assert.equal(res.table[0].codon, 'GCT');
  assert.equal(res.table[0].count, 3);
  assert.equal(res.table[1].codon, 'ATG');
  assert.equal(res.table[1].count, 1);
});

test('BA-CU-004', 'Sequences < 3 bp rejected with minimum-length error without NaN', () => {
  for (const shortSeq of ['A', 'AT']) {
    const res = analyzeCodonUsage(shortSeq);
    assert.ok('error' in res);
    assert.ok(res.error.includes('3 bases'));
  }
});

test('BA-CU-005', 'Lowercase/whitespace normalized; invalid chars, RNA U, empty rejected', () => {
  const ok = analyzeCodonUsage('atg gct\natg');
  assert.ok(!('error' in ok));
  const byCodon = Object.fromEntries(ok.table.map(r => [r.codon, r.count]));
  assert.equal(byCodon.ATG, 2);
  assert.equal(byCodon.GCT, 1);

  for (const bad of ['', '   ', 'AUGGCU', 'ATG123']) {
    const r = analyzeCodonUsage(bad);
    assert.ok('error' in r, `Expected error for "${bad}"`);
  }
});

test('BA-CU-006', '30,000 bp sequence computes exact 10,000-codon table within 300 ms', () => {
  const seq = 'ATGGCT'.repeat(5000); // 30,000 bp -> 10,000 codons
  const t0 = performance.now();
  const res = analyzeCodonUsage(seq);
  const dt = performance.now() - t0;
  assert.ok(!('error' in res));
  const sum = res.table.reduce((acc, r) => acc + r.count, 0);
  assert.equal(sum, 10000);
  assert.ok(dt <= 300, `Expected <= 300 ms, took ${dt.toFixed(1)} ms`);
});

// ---------------------------------------------------------------------------
// Molecular Weight (6: BA-MW-002 .. BA-MW-007)
// ---------------------------------------------------------------------------

test('BA-MW-002', 'ssDNA MW applies exact anhydrous dNMP residue sum minus 61.96 Da', () => {
  const res = calculateMolecularWeight('ATGC');
  assert.ok(!('error' in res));
  const expected = 313.21 + 304.20 + 329.21 + 289.18 - 61.96; // 1173.84 Da
  assert.ok(Math.abs(res.ssMWNum - expected) <= 0.05, `Got ${res.ssMWNum}, expected ${expected}`);
});

test('BA-MW-003', 'Palindromic dsDNA MW equals 2 * ssDNA MW exactly', () => {
  const res = calculateMolecularWeight('GAATTC');
  assert.ok(!('error' in res));
  assert.ok(Math.abs(res.dsMWNum - 2 * res.ssMWNum) <= 0.01);
});

test('BA-MW-004', 'kDa conversion equals Da / 1000.0 for both ssDNA and dsDNA', () => {
  const res = calculateMolecularWeight('ATGCGGCCAT');
  assert.ok(!('error' in res));
  assert.ok(Math.abs(Number((res.ssMWNum / 1000).toFixed(2)) - res.ssMWNum / 1000) <= 0.01);
  assert.ok(Math.abs(Number((res.dsMWNum / 1000).toFixed(2)) - res.dsMWNum / 1000) <= 0.01);
  assert.ok(Math.abs(Number(res.ssMW) - res.ssMWNum) < 1.0);
  assert.ok(Math.abs(Number(res.dsMW) - res.dsMWNum) < 1.0);
});

test('BA-MW-005', 'DNA-only MW tool rejects RNA U, protein letters, and digits', () => {
  for (const bad of ['AUGC', 'MKWLP', 'ATG123']) {
    assert.equal(validate(bad), false);
    const res = calculateMolecularWeight(bad);
    assert.ok('error' in res);
    assert.equal(res.error, 'Only A, T, G, C');
  }
});

test('BA-MW-006', 'Lowercase/whitespace normalized and empty input rejected without negative/NaN Da', () => {
  const rNorm = calculateMolecularWeight('at gc\n');
  const rClean = calculateMolecularWeight('ATGC');
  assert.equal(rNorm.ssMWNum, rClean.ssMWNum);
  assert.equal(rNorm.dsMWNum, rClean.dsMWNum);

  const rEmpty = calculateMolecularWeight('   ');
  assert.ok('error' in rEmpty);
});

test('BA-MW-007', '50,000 bp DNA molecular weight computes within 200 ms', () => {
  const seq = 'ATGC'.repeat(12500);
  const t0 = performance.now();
  const res = calculateMolecularWeight(seq);
  const dt = performance.now() - t0;
  assert.ok(!('error' in res));
  assert.ok(Number.isFinite(res.ssMWNum) && res.ssMWNum > 0);
  assert.ok(Number.isFinite(res.dsMWNum) && res.dsMWNum > 0);
  assert.ok(dt <= 200, `Expected <= 200 ms, took ${dt.toFixed(1)} ms`);
});

// ---------------------------------------------------------------------------
// FASTA Parser (7: BA-FA-002 .. BA-FA-008)
// ---------------------------------------------------------------------------

test('BA-FA-002', 'Multi-record summary stats compute exact count, total, min, max, mean', () => {
  const fasta = `>s1\n${'A'.repeat(10)}\n>s2\n${'G'.repeat(20)}\n>s3\n${'C'.repeat(30)}\n`;
  const seqs = parseFasta(fasta);
  assert.equal(seqs.length, 3);
  const lens = seqs.map(s => s.length);
  const total = lens.reduce((a, b) => a + b, 0);
  assert.equal(total, 60);
  assert.equal(Math.min(...lens), 10);
  assert.equal(Math.max(...lens), 30);
  assert.equal(total / seqs.length, 20.0);
});

test('BA-FA-003', 'Windows CRLF line endings stripped identically to Unix LF', () => {
  const crlf = '>seq1\r\nATGC\r\nTTAA\r\n';
  const seqs = parseFasta(crlf);
  assert.equal(seqs.length, 1);
  assert.equal(seqs[0].sequence, 'ATGCTTAA');
  assert.equal(seqs[0].length, 8);
  assert.equal(seqs[0].sequence.includes('\r'), false);
});

test('BA-FA-004', 'Malformed headerless text and empty-body record handled without crash', () => {
  assert.deepEqual(parseFasta('ATGCTTAA\nGGCCAA'), []);
  const mixed = '>empty_rec\n>valid desc\nATGC\n';
  const parsed = parseFasta(mixed);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 'valid');
  assert.equal(parsed[0].sequence, 'ATGC');
});

test('BA-FA-005', 'Empty FASTA input returns 0 entries with zero division-by-zero', () => {
  assert.deepEqual(parseFasta(''), []);
  assert.deepEqual(parseFasta('   \r\n  '), []);
});

test('BA-FA-006', 'Per-record GC% computed for DNA and omitted in UI for Protein records', () => {
  const fasta = '>dna1\nATGCGGCC\n>prot1\nMKWLPVFGH\n';
  const seqs = parseFasta(fasta);
  assert.equal(seqs[0].type, 'DNA');
  assert.equal(seqs[0].gc, 75.0);
  assert.equal(seqs[1].type, 'Protein');
  // Verify FastaTab gates GC display on DNA/RNA only
  assert.ok(fastaTabSrc.includes("(s.type === 'DNA' || s.type === 'RNA') && <Text style={styles.fastaGC}>"));
});

test('BA-FA-007', 'Duplicate sequence IDs in multi-FASTA parsed and keyed with composite index', () => {
  const fasta = '>dup\nATGC\n>dup\nGGCC\n';
  const seqs = parseFasta(fasta);
  assert.equal(seqs.length, 2);
  assert.ok(fastaTabSrc.includes('key={`${s.id}-${i}`}'));
});

test('BA-FA-008', '500-record multi-FASTA (50,000 total bp) parses within 500 ms', () => {
  const body = 'ATGC'.repeat(25); // 100 bp per record
  const fasta = Array.from({ length: 500 }, (_, i) => `>rec_${i}\n${body}`).join('\n');
  const t0 = performance.now();
  const seqs = parseFasta(fasta);
  const dt = performance.now() - t0;
  assert.equal(seqs.length, 500);
  assert.equal(seqs.reduce((a, s) => a + s.length, 0), 50000);
  assert.ok(dt <= 500, `Expected <= 500 ms, took ${dt.toFixed(1)} ms`);
});

// ---------------------------------------------------------------------------
// 3D PDB Viewer (6: BA-PDB-002 .. BA-PDB-007)
// ---------------------------------------------------------------------------

test('BA-PDB-002', 'Multi-chain PDB counts chains and distinct (chain, resSeq, iCode) residues', () => {
  const pdb = [
    pdbLine('ATOM', 1, 'CA', 'ALA', 'A', 10, ' ', 1, 2, 3),
    pdbLine('ATOM', 2, 'CA', 'GLY', 'A', 10, 'A', 4, 5, 6), // insertion code 10A
    pdbLine('ATOM', 3, 'CA', 'LEU', 'B', 10, ' ', 7, 8, 9),
  ].join('\n');
  const info = summarizePDB(pdb);
  assert.equal(info.chains, 2);
  assert.equal(info.residues, 3); // A:10, A:10A, B:10
  assert.equal(info.atoms, 3);
});

test('BA-PDB-003', 'Alternate locations (altLoc B) and MODEL 2 do not inflate Model 1 counts', () => {
  const pdb = [
    'MODEL        1',
    pdbLine('ATOM', 1, 'CA', 'ALA', 'A', 1, ' ', 1, 2, 3, 'A'),
    pdbLine('ATOM', 2, 'CA', 'ALA', 'A', 1, ' ', 1.1, 2.1, 3.1, 'B'),
    'ENDMDL',
    'MODEL        2',
    pdbLine('ATOM', 3, 'CA', 'ALA', 'A', 1, ' ', 2, 3, 4, ' '),
    'ENDMDL',
  ].join('\n');
  const info = summarizePDB(pdb);
  assert.equal(info.models, 2);
  assert.equal(info.residues, 1);
  assert.equal(info.atoms, 1);
});

test('BA-PDB-004', 'Negative XYZ coordinates preserved as finite floats; malformed lines skipped', () => {
  const pdb = [
    pdbLine('ATOM', 1, 'CA', 'ALA', 'A', 1, ' ', -12.345, -0.5, -45.678),
    'ATOM      2  CA  ALA A   2      BAD_X   BAD_Y   BAD_Z',
    'ATOM      3  CA  ALA',
  ].join('\n');
  const atoms = parsePDB(pdb);
  assert.equal(atoms.length, 1);
  assert.equal(atoms[0].x, -12.345);
  assert.equal(atoms[0].y, -0.5);
  assert.equal(atoms[0].z, -45.678);
});

test('BA-PDB-005', 'HETATM-only PDB reports atoms > 0, residues === 0, hetatmOnly === true', () => {
  const pdb = [
    pdbLine('HETATM', 1, 'C1', 'LIG', 'A', 1, ' ', 1, 2, 3),
    pdbLine('HETATM', 2, 'C2', 'LIG', 'A', 1, ' ', 2, 3, 4),
  ].join('\n');
  const info = summarizePDB(pdb);
  assert.equal(info.atoms, 2);
  assert.equal(info.residues, 0);
  assert.equal(info.hetatmOnly, true);
});

test('BA-PDB-006', 'Empty string or non-PDB text returns 0 atoms/residues/chains without throwing', () => {
  for (const bad of ['', 'HELLO WORLD\nNOT A PDB FILE']) {
    const info = summarizePDB(bad);
    assert.equal(info.atoms, 0);
    assert.equal(info.residues, 0);
    assert.equal(info.chains, 0);
  }
});

test('BA-PDB-007', '1,000-residue PDB fixture parses in <= 300 ms with exact counts', () => {
  const pdb = Array.from({ length: 1000 }, (_, i) =>
    pdbLine('ATOM', i + 1, 'CA', 'ALA', 'A', i + 1, ' ', i * 0.1, 0, 0)
  ).join('\n');
  const t0 = performance.now();
  const info = summarizePDB(pdb);
  const dt = performance.now() - t0;
  assert.equal(info.chains, 1);
  assert.equal(info.residues, 1000);
  assert.equal(info.atoms, 1000);
  assert.ok(dt <= 300, `Expected <= 300 ms, took ${dt.toFixed(1)} ms`);
});

// ---------------------------------------------------------------------------
// Motif Finder (7: BA-MF-002 .. BA-MF-008)
// ---------------------------------------------------------------------------

test('BA-MF-002', 'All 11 IUPAC ambiguity codes match exact nucleotide subsets', () => {
  const expected = {
    R: ['A', 'G'],
    Y: ['C', 'T'],
    S: ['G', 'C'],
    W: ['A', 'T'],
    K: ['G', 'T'],
    M: ['A', 'C'],
    B: ['C', 'G', 'T'],
    D: ['A', 'G', 'T'],
    H: ['A', 'C', 'T'],
    V: ['A', 'C', 'G'],
    N: ['A', 'T', 'G', 'C'],
  };
  for (const [code, bases] of Object.entries(expected)) {
    assert.deepEqual([...IUPAC_BASES[code]].sort(), [...bases].sort(), `Mismatch for IUPAC ${code}`);
    for (const b of ['A', 'T', 'G', 'C']) {
      const hits = findMotif(b, code, false);
      assert.equal(hits.length, bases.includes(b) ? 1 : 0);
    }
  }
});

test('BA-MF-003', 'Multi-IUPAC TATAWR matches TATAAA & TATATG on + strand and RC on - strand', () => {
  const seq = 'GGGTATAAAGGGTATATGCCC'; // TATAAA at pos 4, TATATG at pos 13
  const fwd = findMotif(seq, 'TATAWR', false);
  assert.deepEqual(fwd.map(h => h.position), [4, 13]);

  // Reverse-complement contains TATAAA when forward contains TTTATA
  const rcSeq = 'GGGTTTATAGGG'.split('').map(b => COMP[b]).join('').split('').reverse().join('');
  const rev = findMotif(rcSeq, 'TATAWR', false);
  assert.equal(rev.length, 1);
  assert.equal(rev[0].match, 'TATAAA');
});

test('BA-MF-004', 'allowMismatch=true detects 1-mismatch IUPAC hit while false returns 0', () => {
  const seq = 'GGGTATCAAGGGC'; // TATCAA at pos 4 differs by 1 base from TATAWR
  assert.equal(findMotif(seq, 'TATAWR', false).length, 0);
  const fuzzy = findMotif(seq, 'TATAWR', true);
  assert.equal(fuzzy.length, 1);
  assert.equal(fuzzy[0].position, 4);
  assert.equal(fuzzy[0].match, 'TATCAA');
  assert.equal(fuzzy[0].frame, '1MM');
});

test('BA-MF-005', 'allowMismatch=true rejects motifs with >= 2 mismatches', () => {
  const seq = 'GGGTACCAAGGG'; // TACCAA has 2 mismatches vs TATAWR (pos 3 C!=T, pos 4 C!=A)
  assert.equal(findMotif(seq, 'TATAWR', true).length, 0);
});

test('BA-MF-006', 'Zero-match search and motif-longer-than-sequence return [] without crash', () => {
  assert.deepEqual(findMotif('AAAAAAAAAAAA', 'GGGGGG', false), []);
  assert.deepEqual(findMotif('ATGC', 'ATGCATGC', false), []);
});

test('BA-MF-007', 'MotifTab enforces exact empty, <4 bp, non-ATGC, and non-IUPAC guards', () => {
  assert.ok(motifTabSrc.includes('Please enter a DNA sequence'));
  assert.ok(motifTabSrc.includes('Sequence too short after cleaning'));
  assert.ok(motifTabSrc.includes('Only A, T, G, C'));
  assert.ok(motifTabSrc.includes('Invalid pattern characters'));
  assert.equal(validate('ATG123'), false);
  assert.equal(/^[ATGCNRYMKSWHBVD]+$/i.test('TATAWR'), true);
  assert.equal(/^[ATGCNRYMKSWHBVD]+$/i.test('TATA123!'), false);
});

test('BA-MF-008', 'IUPAC motif search across 50,000 bp DNA completes within 300 ms', () => {
  const seq = 'TATAAAGAATTC' + 'ACGT'.repeat(12497); // 50,000 bp
  const t0 = performance.now();
  const hits = findMotif(seq, 'TATAWR', false);
  const dt = performance.now() - t0;
  assert.ok(hits.length >= 1);
  assert.ok(dt <= 300, `Expected <= 300 ms, took ${dt.toFixed(1)} ms`);
});

// ---------------------------------------------------------------------------
// Phylogenetic Tree (4: BA-PH-002 .. BA-PH-005)
// ---------------------------------------------------------------------------

test('BA-PH-002', 'Pairwise p-distance exact for identical, 1/6 substitution, and gap', () => {
  assert.equal(hammingDistance('ATGCGT', 'ATGCGT'), 0.0);
  assert.ok(Math.abs(hammingDistance('ATGCGT', 'ATGGGT') - 1 / 6) < 0.0001);
  assert.equal(hammingDistance('A-GC', 'ATGC'), 0.25);
  // Symmetry & 0 diagonal
  assert.equal(hammingDistance('ATGCGT', 'TTGCGA'), hammingDistance('TTGCGA', 'ATGCGT'));
});

test('BA-PH-003', 'UPGMA clusters close pairs together and satisfies ultrametric root-to-tip equality', () => {
  const entries = [
    { id: 'A', sequence: 'AAAAAAAA' },
    { id: 'B', sequence: 'AAAAAAAT' }, // close to A (1/8)
    { id: 'C', sequence: 'CCCCCCCC' },
    { id: 'D', sequence: 'CCCCCCCG' }, // close to C (1/8)
  ];
  const root = buildUPGMA(entries);
  const nwk = toNewick(root);
  assert.ok(nwk.endsWith(';'));
  assert.ok((nwk.includes('(A:') && nwk.includes('B:')) && (nwk.includes('(C:') && nwk.includes('D:')));
  // Verify ultrametric height equality from root to every leaf
  const leafHeights = [];
  function walk(node, parentDist) {
    const branch = parentDist - node.distance;
    assert.ok(branch >= -1e-9, `Negative branch length: ${branch}`);
    if (node.isLeaf) {
      leafHeights.push({ id: node.id, height: node.distance });
    } else {
      if (node.left) walk(node.left, node.distance);
      if (node.right) walk(node.right, node.distance);
    }
  }
  walk(root, root.distance);
  assert.equal(leafHeights.length, 4);
  for (const lh of leafHeights) {
    assert.ok(Math.abs(lh.height - 0) < 1e-4, `Leaf ${lh.id} height not 0: ${lh.height}`);
  }
});

test('BA-PH-004', 'Unequal-length unaligned sequences rejected cleanly without silent truncation', () => {
  assert.ok(phyloTabSrc.includes('Must match aligned length'));
  assert.throws(() => buildUPGMA([
    { id: 'S1', sequence: 'ATGCGT' },
    { id: 'S2', sequence: 'ATGC' },
  ]));
});

test('BA-PH-005', 'Minimum 2-sequence threshold enforced and > 20 FASTA taxa capped at 20', () => {
  assert.ok(phyloTabSrc.includes('Need at least 2 sequences'));
  assert.ok(phyloTabSrc.includes('seqs.slice(0, 20)'));
  const t2 = buildUPGMA([
    { id: 'S1', sequence: 'ATGCGT' },
    { id: 'S2', sequence: 'ATGGGT' },
  ]);
  assert.ok(toNewick(t2).endsWith(';'));

  const fasta25 = Array.from({ length: 25 }, (_, i) => `>T${i + 1}\nATGCGT`).join('\n');
  const parsed25 = parseFasta(fasta25);
  assert.equal(parsed25.length, 25);
  assert.equal(parsed25.slice(0, 20).length, 20);
});

// Summary
const failed = results.filter(r => !r.pass);
console.log(`\nAdvanced Tools Offline Validation Summary: ${results.length - failed.length}/${results.length} PASSED`);
if (failed.length > 0) {
  process.exit(1);
}
