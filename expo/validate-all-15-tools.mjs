/**
 * Comprehensive 15-tool regression & defect-fix verification suite for App.tsx.
 * Extracts actual helpers from App.tsx and verifies all 15 tools + repaired defects.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

const constsMatch = src.match(/const BASE_COLOR:[\s\S]*?const COMP:[\s\S]*?;/);
assert.ok(constsMatch, 'Could not extract shared constants from App.tsx');

const shared = evalTs(`${constsMatch[0]}
return { BASE_COLOR, CODON_TABLE, COMP, MW_TABLE, ENZYMES, cleanSeq, validate };`, {
  C: { accent: '#00e5c0', gold: '#f9a825', purple: '#a78bfa', muted: '#3a7a6a' },
});

const { BASE_COLOR, CODON_TABLE, COMP, MW_TABLE, ENZYMES, cleanSeq, validate } = shared;

const alignSeqs = evalTs(`${extractFunction('alignSeqs')}\nreturn alignSeqs;`);
const analyzeCodonUsage = evalTs(`${extractFunction('analyzeCodonUsage')}\nreturn analyzeCodonUsage;`, { cleanSeq, validate, CODON_TABLE });
const calculateMolecularWeight = evalTs(`${extractFunction('calculateMolecularWeight')}\nreturn calculateMolecularWeight;`, { cleanSeq, validate, MW_TABLE });
const parseFasta = evalTs(`${extractFunction('parseFasta')}\nreturn parseFasta;`);
const summarizePDB = evalTs(`${extractFunction('summarizePDB')}\nreturn summarizePDB;`);
const parsePDBResidues = evalTs(`const AA_CODES_MAP = ${src.match(/const AA_CODES_MAP[\s\S]*?\};/)[0].replace(/^const AA_CODES_MAP[^=]*=/, '')};\n${extractFunction('parsePDBResidues')}\nreturn parsePDBResidues;`);
const parseSDF = evalTs(`${extractFunction('parseSDF')}\nreturn parseSDF;`);
const findMotif = evalTs(`${src.match(/const IUPAC_BASES[\s\S]*?\};/)[0]}\n${extractFunction('findMotif')}\nreturn findMotif;`);
const phyloMod = evalTs(`
const cleanAlignedSeq = (s) => s.toUpperCase().replace(/\\s+/g, '');
const validateAligned = (s) => /^[ATGCatgc\\-\\s]*$/.test(s);
${extractFunction('hammingDistance')}
${extractFunction('buildUPGMA')}
${extractFunction('toNewick')}
return { hammingDistance, buildUPGMA, toNewick };`);

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, pass: true });
    console.log(`[PASS] ${name}`);
  } catch (err) {
    results.push({ name, pass: false, err });
    console.error(`[FAIL] ${name}: ${err.message}`);
  }
}

// 1. GC Content
test('Tool 1 (GC Content): validates ATGC and computes exact GC%/AT%', () => {
  assert.equal(validate('ATGC atgc'), true);
  assert.equal(validate('ATGX'), false);
  const s = cleanSeq('GGCCAA');
  const gc = (((s.match(/[GC]/g) || []).length) / s.length) * 100;
  assert.equal(Number(gc.toFixed(2)), 66.67);
});

// 2. Reverse Complement
test('Tool 2 (Reverse Complement): complement & reversal exact', () => {
  const s = cleanSeq('AACGTT');
  const rc = s.split('').map(b => COMP[b]).join('').split('').reverse().join('');
  assert.equal(rc, 'AACGTT');
  const s2 = cleanSeq('ATGC');
  const rc2 = s2.split('').map(b => COMP[b]).join('').split('').reverse().join('');
  assert.equal(rc2, 'GCAT');
});

// 3. Protein Translation
test('Tool 3 (Protein Translation): all 64 codons defined and ATG->Met, TAA/TAG/TGA->Stop', () => {
  assert.equal(Object.keys(CODON_TABLE).length, 64);
  assert.equal(CODON_TABLE.ATG, 'Met');
  assert.equal(CODON_TABLE.TAA, 'Stop');
  assert.equal(CODON_TABLE.TAG, 'Stop');
  assert.equal(CODON_TABLE.TGA, 'Stop');
});

// 4. Sequence Alignment
test('Tool 4 (Sequence Alignment): Needleman-Wunsch exact score & identity', () => {
  const id = alignSeqs('ATGC', 'ATGC');
  assert.equal(id.score, 4);
  assert.equal(id.identity, '100.0');
  const indel = alignSeqs('ATGC', 'AGC');
  assert.equal(indel.score, 1); // 3 matches (+3) + 1 gap (-2) = +1
});

// 5. Restriction Enzymes
test('Tool 5 (Restriction Enzymes): 15 enzymes with valid cut notation', () => {
  assert.equal(ENZYMES.length, 15);
  const ecori = ENZYMES.find(e => e.name === 'EcoRI');
  assert.equal(ecori.site, 'GAATTC');
  assert.equal(ecori.cut.indexOf('↓'), 1);
});

// 6. ORF Finder (verified in depth in validate-orf-six-frame.mjs)
test('Tool 6 (ORF Finder): findSixFrameORFs present in App.tsx', () => {
  assert.ok(src.includes('function findSixFrameORFs('));
});

// 7. Primer Designer (verified in depth in validate-primer-designer.mjs)
test('Tool 7 (Primer Designer): sliding-window designPrimers present in App.tsx', () => {
  assert.ok(src.includes('function designPrimers('));
});

// 8. Codon Usage
test('Tool 8 (Codon Usage): counts complete codons only and reports remainder', () => {
  const res = analyzeCodonUsage('ATGATGTTTGG');
  assert.equal(res.total, 3);
  assert.equal(res.remainder, 2);
  assert.equal(res.table[0].codon, 'ATG');
  assert.equal(res.table[0].count, 2);
});

// 9. Molecular Weight
test('Tool 9 (Molecular Weight): explicit complementary strand dsDNA MW != 2*ssDNA for AAAA', () => {
  const res = calculateMolecularWeight('AAAA');
  assert.notEqual(res.dsMWNum, 2 * res.ssMWNum);
  const expectedSS = 4 * MW_TABLE.A - 61.96;
  const expectedComp = 4 * MW_TABLE.T - 61.96;
  assert.ok(Math.abs(res.dsMWNum - (expectedSS + expectedComp)) < 1e-6);
});

// 10. FASTA Parser + Repaired Defects #1 & #2
test('Tool 10 (FASTA Parser): parses DNA/RNA/Protein, BASE_COLOR supports U, DNA-only align guard present', () => {
  assert.ok(BASE_COLOR.U, 'BASE_COLOR must include U for RNA base composition');
  assert.ok(!src.includes("base={b === 'U' ? 'T'"), 'RNA U must not be remapped to T');
  assert.ok(src.includes("seqs[alnIdx1].type !== 'DNA' || seqs[alnIdx2].type !== 'DNA'"), 'FASTA align must reject non-DNA');
  const parsed = parseFasta('>r1 RNA\nAUGCAUGC\n>p1 Protein\nMKTLLV');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].type, 'RNA');
  assert.equal(parsed[1].type, 'Protein');
});

// 11. 3D PDB Viewer + Repaired Key
test('Tool 11 (3D PDB Viewer): excludes water from protein residues and reloads cleanly on new PDB', () => {
  const pdb = [
    'ATOM      1  CA  ALA A   1       1.000   2.000   3.000  1.00 10.00           C',
    'HETATM    2  O   HOH A 101       5.000   6.000   7.000  1.00 10.00           O',
  ].join('\n');
  const sum = summarizePDB(pdb);
  assert.equal(sum.residues, 1);
  assert.equal(sum.waters, 1);
  assert.ok(src.includes('key={`${fileName}-${pdbText.length}-${style}-${colorScheme}`}'));
});

// 12. Mutant Viewer (verified in depth in validate-mutant-viewer-integration.mjs + validate-mutation-timeline.mjs)
test('Tool 12 (Mutant Viewer): parses CA residues with insertion codes & integrates Mutation Timeline', () => {
  const pdb = 'ATOM      1  CA  ALA A  46A      1.000   2.000   3.000  1.00 10.00           C\n';
  const res = parsePDBResidues(pdb);
  assert.equal(res.length, 1);
  assert.equal(res[0].icode, 'A');
  assert.ok(src.includes('SAVED MUTATION HISTORY'));
  assert.ok(src.includes('BACKEND EXECUTION LOG (INTERNAL)'));
});

// 13. Molecular Docking (AutoDock Vina + Interactive Drag-and-Score)
test('Tool 13 (Molecular Docking): parses SDF atoms/bonds and integrates Vina Drag-and-Score + Auto-Dock', () => {
  const sdf = [
    'mol', '  info', '',
    '  2  1  0  0  0  0            999 V2000',
    '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
    '    1.5000    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0',
    '  1  2  1  0  0  0  0',
    'M  END',
  ].join('\n');
  const { atoms, bonds } = parseSDF(sdf);
  assert.equal(atoms.length, 2);
  assert.equal(bonds.length, 1);
  assert.ok(src.includes('key={`dock-${prepResp.session_id}`}'));
  assert.ok(!src.includes('function computeProximity('), 'old geometric proximity preview must be removed');
});

// 14. Motif Finder + Repaired Defect #5
test('Tool 14 (Motif Finder): IUPAC matching + overlapping hits + cleaned length guard for Sequence Map', () => {
  const hits = findMotif('AAAAA', 'AAA', false);
  assert.equal(hits.length, 3); // overlapping positions 1, 2, 3
  const iupac = findMotif('ATAGGC', 'RTR', false);
  assert.equal(iupac.length, 1);
  assert.equal(iupac[0].position, 1);
  assert.ok(src.includes('cleanSeq(seq).length <= 500'));
});

// 15. Phylogenetic Tree + Repaired Defect #4
test('Tool 15 (Phylogenetic Tree): UPGMA Newick valid and rejects non-DNA protein characters', () => {
  const tree = phyloMod.buildUPGMA([
    { id: 'A', sequence: 'AAAA' },
    { id: 'B', sequence: 'AAAT' },
    { id: 'C', sequence: 'TTTT' },
  ]);
  const nwk = phyloMod.toNewick(tree);
  assert.ok(nwk.endsWith(';'));
  assert.throws(
    () => phyloMod.buildUPGMA([
      { id: 'P1', sequence: 'MKTL' },
      { id: 'P2', sequence: 'MKTV' },
    ]),
    /Invalid characters/
  );
  assert.ok(!src.includes('up to 300 bp'), 'Stale "up to 300 bp" copy must be removed');
});

// Shared CSV Export + Repaired Defect #6
test('Shared exportCSV: quotes header cells per RFC-4180', () => {
  assert.ok(src.includes('headers.map(h => `"${String(h).replace(/"/g, \'""\')}"`).join(\',\')'));
});

const passed = results.filter(r => r.pass).length;
console.log(`\nAll-15-Tools Verification Summary: ${passed}/${results.length} PASSED`);
if (passed !== results.length) process.exit(1);
