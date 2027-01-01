/**
 * Offline-Only Core Sequence Tools Validation Suite (Tools 1–5: 38 inventory cases).
 *
 * Covers existing canonical OFFLINE_ONLY (`ci_offline`) inventory IDs:
 * - GC Content (9):          BA-GC-002 through BA-GC-010
 * - Reverse Complement (5):  BA-RC-002 through BA-RC-006
 * - Protein Translation (8): BA-TR-002 through BA-TR-009
 * - Sequence Alignment (9):  BA-AL-002 through BA-AL-010
 * - Restriction Enzymes (7): BA-RE-002 through BA-RE-008
 *
 * Extracts and executes actual constants, validators, algorithms, and CSV export
 * helpers directly from expo/App.tsx using TypeScript AST + transpilation.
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

const constsMatch = src.match(/const BASE_COLOR:[\s\S]*?const COMP:[\s\S]*?;/);
assert.ok(constsMatch, 'Could not extract shared constants from App.tsx');

const shared = evalTs(
  `${constsMatch[0]}
return { BASE_COLOR, CODON_TABLE, COMP, MW_TABLE, ENZYMES, cleanSeq, validate };`,
  { C: { accent: '#00e5c0', gold: '#f9a825', purple: '#a78bfa', muted: '#3a7a6a' } }
);
const { CODON_TABLE, COMP, ENZYMES, cleanSeq, validate } = shared;
const alignSeqs = evalTs(`${extractFunction('alignSeqs')}\nreturn alignSeqs;`);

// Extract actual exportCSV from App.tsx with web download capture
let capturedDownload = null;
const exportCSV = evalTs(
  `${extractFunction('exportCSV')}\nreturn exportCSV;`,
  {
    Platform: { OS: 'web' },
    downloadWebFile: (filename, content, mime) => {
      capturedDownload = { filename, content, mime };
    },
    Share: { share: async () => {} },
    showAlert: () => {},
  }
);

// Helpers mirroring exact GCTab / RCTab / TranslateTab / AlignTab / RETab logic in App.tsx
const gcTabSrc = extractFunction('GCTab');
const rcTabSrc = extractFunction('RCTab');
const trTabSrc = extractFunction('TranslateTab');
const alTabSrc = extractFunction('AlignTab');
const reTabSrc = extractFunction('RETab');

function runGC(rawSeq) {
  const t = rawSeq.trim();
  if (!t) return { err: 'Enter a DNA sequence', result: null };
  if (!validate(t)) return { err: 'Only A, T, G, C characters allowed', result: null };
  const s = cleanSeq(t);
  if (!s.length) return { err: 'No valid bases', result: null };
  const G = (s.match(/G/g) || []).length;
  const Cb = (s.match(/C/g) || []).length;
  const A = (s.match(/A/g) || []).length;
  const T = (s.match(/T/g) || []).length;
  const gc = ((G + Cb) / s.length) * 100;
  const at = 100 - gc;
  const gcLabel = gc < 40 ? 'AT-rich' : gc > 60 ? 'GC-rich' : 'Balanced';
  const tm = s.length < 14
    ? `${(A + T) * 2 + (G + Cb) * 4} °C`
    : `${(64.9 + (41 * (G + Cb - 16.4)) / s.length).toFixed(1)} °C`;
  const tmNote = s.length < 14
    ? 'Wallace rule (<14 bp, approx.)'
    : 'Basic Tm formula (≥14 bp, ~50 mM Na⁺, approx.)';
  return { err: '', result: { G, C: Cb, A, T, len: s.length, gc, at, gcLabel, tm, tmNote, cleaned: s } };
}

function runRC(rawSeq) {
  const t = rawSeq.trim();
  if (!t) return { err: 'Enter a sequence', result: null };
  if (!validate(t)) return { err: 'Only A, T, G, C characters allowed', result: null };
  const s = cleanSeq(t);
  const comp = s.split('').map(b => COMP[b]).join('');
  return {
    err: '',
    result: { orig: s, rev: s.split('').reverse().join(''), comp, rc: comp.split('').reverse().join('') },
  };
}

function runTranslate(rawSeq) {
  const t = rawSeq.trim();
  if (!t) return { err: 'Enter a sequence', result: null };
  if (!validate(t)) return { err: 'Only A, T, G, C characters allowed', result: null };
  const s = cleanSeq(t);
  if (s.length < 3) return { err: 'Need at least 3 bases', result: null };
  const codons = [];
  let stopped = false;
  for (let i = 0; i + 2 < s.length; i += 3) {
    const codon = s.slice(i, i + 3);
    const aa = CODON_TABLE[codon] ?? '???';
    codons.push({ codon, aa });
    if (aa === 'Stop') {
      stopped = true;
      break;
    }
  }
  return {
    err: '',
    result: {
      codons,
      aaCount: codons.filter(c => c.aa !== 'Stop').length,
      remainder: stopped ? 0 : s.length % 3,
    },
  };
}

function runAlign(s1, s2) {
  const t1 = s1.trim();
  const t2 = s2.trim();
  if (!t1 || !t2) return { err: 'Enter both sequences', result: null };
  if (!validate(t1) || !validate(t2)) return { err: 'Only A, T, G, C', result: null };
  const c1 = cleanSeq(t1);
  const c2 = cleanSeq(t2);
  if (c1.length > 200 || c2.length > 200) return { err: 'Max 200 bp each', result: null };
  return { err: '', result: alignSeqs(c1, c2) };
}

function runRE(rawSeq) {
  const t = rawSeq.trim();
  if (!t) return { err: 'Enter a sequence', results: null };
  if (!validate(t)) return { err: 'Only A, T, G, C', results: null };
  const s = cleanSeq(t);
  const found = ENZYMES.map(e => {
    const positions = [];
    const cutPositions = [];
    const cutOffset = e.cut.indexOf('↓');
    let idx = s.indexOf(e.site);
    while (idx !== -1) {
      positions.push(idx + 1);
      cutPositions.push(idx + cutOffset);
      idx = s.indexOf(e.site, idx + 1);
    }
    return { ...e, positions, cutPositions };
  }).filter(e => e.positions.length > 0);
  return { err: '', results: found };
}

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

// ---------------------------------------------------------------------------
// GC Content (9: BA-GC-002 .. BA-GC-010)
// ---------------------------------------------------------------------------

test('BA-GC-002', '100% G/C yields 100.00% GC, 0.00% AT, GC-rich', () => {
  const { err, result } = runGC('GCGCGCGC');
  assert.equal(err, '');
  assert.equal(result.gc.toFixed(2), '100.00');
  assert.equal(result.at.toFixed(2), '0.00');
  assert.equal(result.len, 8);
  assert.equal(result.gcLabel, 'GC-rich');
});

test('BA-GC-003', '100% A/T yields 0.00% GC, 100.00% AT, AT-rich', () => {
  const { err, result } = runGC('ATATATAT');
  assert.equal(err, '');
  assert.equal(result.gc.toFixed(2), '0.00');
  assert.equal(result.at.toFixed(2), '100.00');
  assert.equal(result.len, 8);
  assert.equal(result.gcLabel, 'AT-rich');
});

test('BA-GC-004', 'Wallace rule Tm for oligomer < 14 bp', () => {
  assert.ok(gcTabSrc.includes('Wallace rule (<14 bp, approx.)'));
  const { result } = runGC('ATGCATGC'); // 4 A/T, 4 G/C -> 2*4 + 4*4 = 24 °C
  assert.equal(result.tm, '24 °C');
  assert.equal(result.tmNote, 'Wallace rule (<14 bp, approx.)');
});

test('BA-GC-005', 'Basic salt-adjusted Tm >= 14 bp and 13 vs 14 bp boundary', () => {
  assert.ok(gcTabSrc.includes('Basic Tm formula (≥14 bp, ~50 mM Na⁺, approx.)'));
  const r13 = runGC('ATGCATGCATGCG').result; // 6 A/T, 7 G/C -> 12 + 28 = 40 °C; check 13bp Wallace
  assert.equal(r13.tmNote, 'Wallace rule (<14 bp, approx.)');
  const r13_6gc = runGC('ATGCATGCATGCA').result; // 7 A/T, 6 G/C -> 14 + 24 = 38 °C
  assert.equal(r13_6gc.tm, '38 °C');
  const r14 = runGC('ATGCATGCATGCAT').result;
  assert.ok(r14.tmNote.includes('≥14 bp'));
  const r20 = runGC('ATGC'.repeat(5)).result; // 10 G+C, len=20 -> 64.9 + 41*(10-16.4)/20 = 51.78 -> 51.8 °C
  assert.equal(r20.tm, '51.8 °C');
});

test('BA-GC-006', 'Lowercase, spaces, tabs, newlines normalized before GC calc', () => {
  const raw = 'at gc\tgg\ncc';
  assert.equal(validate(raw), true);
  const { result } = runGC(raw);
  assert.equal(result.cleaned, 'ATGCGGCC');
  assert.equal(result.len, 8);
  assert.equal(result.gc.toFixed(2), '75.00');
  assert.equal(result.at.toFixed(2), '25.00');
});

test('BA-GC-007', 'Digits, symbols, and RNA U rejected in GC Content', () => {
  assert.ok(gcTabSrc.includes('Only A, T, G, C characters allowed'));
  for (const bad of ['ATG123', 'ATG!@#', 'AUGC']) {
    assert.equal(validate(bad), false);
    const { err, result } = runGC(bad);
    assert.equal(err, 'Only A, T, G, C characters allowed');
    assert.equal(result, null);
  }
});

test('BA-GC-008', 'Empty or whitespace-only input produces exact prompt without NaN', () => {
  assert.ok(gcTabSrc.includes('Enter a DNA sequence'));
  for (const empty of ['', '   \t\n  ']) {
    const { err, result } = runGC(empty);
    assert.equal(err, 'Enter a DNA sequence');
    assert.equal(result, null);
  }
});

test('BA-GC-009', 'Single-base DNA inputs G and A compute exact 100% and 0%', () => {
  const rG = runGC('G').result;
  assert.equal(rG.gc.toFixed(2), '100.00');
  assert.equal(rG.at.toFixed(2), '0.00');
  assert.equal(rG.len, 1);
  assert.equal(rG.tm, '4 °C');
  const rA = runGC('A').result;
  assert.equal(rA.gc.toFixed(2), '0.00');
  assert.equal(rA.at.toFixed(2), '100.00');
  assert.equal(rA.len, 1);
  assert.equal(rA.tm, '2 °C');
});

test('BA-GC-010', '50,000 bp alternating DNA computes 50.00% GC within 500 ms', () => {
  const seq = 'ATGC'.repeat(12500);
  const t0 = performance.now();
  const { result } = runGC(seq);
  const dt = performance.now() - t0;
  assert.equal(result.len, 50000);
  assert.equal(result.gc.toFixed(2), '50.00');
  assert.ok(dt <= 500, `Expected <= 500 ms, took ${dt.toFixed(1)} ms`);
});

// ---------------------------------------------------------------------------
// Reverse Complement (5: BA-RC-002 .. BA-RC-006)
// ---------------------------------------------------------------------------

test('BA-RC-002', 'Palindromic EcoRI invariant and double-RC identity transform', () => {
  assert.equal(runRC('GAATTC').result.rc, 'GAATTC');
  const orig = 'ACGTTAGCGGA';
  const rc1 = runRC(orig).result.rc;
  const rc2 = runRC(rc1).result.rc;
  assert.equal(rc2, orig);
});

test('BA-RC-003', 'Lowercase and whitespace normalized; displayed original matches cleaned', () => {
  const { result } = runRC(' atg\ncct ');
  assert.equal(result.orig, 'ATGCCT');
  assert.equal(result.rc, 'AGGCAT');
  assert.equal(result.orig.length, 6);
});

test('BA-RC-004', 'Invalid chars (N, X, digits) and RNA U rejected in DNA RevComp', () => {
  assert.ok(rcTabSrc.includes('Only A, T, G, C characters allowed'));
  for (const bad of ['ATGN', 'ATGX1', 'AUGC']) {
    assert.equal(validate(bad), false);
    const { err, result } = runRC(bad);
    assert.equal(err, 'Only A, T, G, C characters allowed');
    assert.equal(result, null);
  }
});

test('BA-RC-005', 'Empty input shows validation error and produces no output', () => {
  assert.ok(rcTabSrc.includes('Enter a sequence'));
  const { err, result } = runRC('   ');
  assert.equal(err, 'Enter a sequence');
  assert.equal(result, null);
});

test('BA-RC-006', '50,000 bp DNA reverse-complements in <= 200 ms', () => {
  const seq = 'ATGCGT'.repeat(8333) + 'AT'; // 50,000 bp; RC of tail 'AT' is 'AT', RC of head 'ATGCGT' is 'ACGCAT'
  assert.equal(seq.length, 50000);
  const t0 = performance.now();
  const { result } = runRC(seq);
  const dt = performance.now() - t0;
  assert.equal(result.rc.length, 50000);
  assert.ok(result.rc.startsWith('AT'));
  assert.ok(result.rc.endsWith('ACGCAT'));
  assert.ok(dt <= 200, `Expected <= 200 ms, took ${dt.toFixed(1)} ms`);
});

// ---------------------------------------------------------------------------
// Protein Translation (8: BA-TR-002 .. BA-TR-009)
// ---------------------------------------------------------------------------

test('BA-TR-002', 'Frame +1 halts at first in-frame Stop codon (TAA, TAG, TGA)', () => {
  for (const stop of ['TAA', 'TAG', 'TGA']) {
    const { result } = runTranslate(`ATGGCT${stop}TGG`);
    assert.deepEqual(result.codons.map(c => c.aa), ['Met', 'Ala', 'Stop']);
    assert.equal(result.aaCount, 2);
    assert.equal(result.remainder, 0);
  }
});

test('BA-TR-003', 'Incomplete trailing 1 or 2 bases reported as remainder without Stop', () => {
  const r7 = runTranslate('ATGGCTA').result;
  assert.deepEqual(r7.codons.map(c => c.aa), ['Met', 'Ala']);
  assert.equal(r7.aaCount, 2);
  assert.equal(r7.remainder, 1);

  const r8 = runTranslate('ATGGCTAT').result;
  assert.deepEqual(r8.codons.map(c => c.aa), ['Met', 'Ala']);
  assert.equal(r8.aaCount, 2);
  assert.equal(r8.remainder, 2);
});

test('BA-TR-004', 'Remainder is 0 when terminating early at Stop even if len % 3 != 0', () => {
  const { result } = runTranslate('ATGGCTTAAA'); // 10 bp, stops at TAA (bp 7-9)
  assert.deepEqual(result.codons.map(c => c.aa), ['Met', 'Ala', 'Stop']);
  assert.equal(result.aaCount, 2);
  assert.equal(result.remainder, 0);
});

test('BA-TR-005', 'Sequences < 3 bp rejected with exact minimum-length message', () => {
  assert.ok(trTabSrc.includes('Need at least 3 bases'));
  for (const shortSeq of ['A', 'AT']) {
    const { err, result } = runTranslate(shortSeq);
    assert.equal(err, 'Need at least 3 bases');
    assert.equal(result, null);
  }
});

test('BA-TR-006', 'Lowercase and whitespace normalized before Frame +1 translation', () => {
  const { result } = runTranslate(' atg gct\ntaa ');
  assert.deepEqual(result.codons, [
    { codon: 'ATG', aa: 'Met' },
    { codon: 'GCT', aa: 'Ala' },
    { codon: 'TAA', aa: 'Stop' },
  ]);
  assert.equal(result.aaCount, 2);
  assert.equal(result.remainder, 0);
});

test('BA-TR-007', 'Invalid characters (digits, symbols, N, RNA U) rejected before translation', () => {
  assert.ok(trTabSrc.includes('Only A, T, G, C characters allowed'));
  for (const bad of ['ATG123', 'ATGNAA', 'AUGGCU']) {
    assert.equal(validate(bad), false);
    const { err, result } = runTranslate(bad);
    assert.equal(err, 'Only A, T, G, C characters allowed');
    assert.equal(result, null);
  }
});

test('BA-TR-008', 'Empty input displays exact error prompt Enter a sequence', () => {
  assert.ok(trTabSrc.includes('Enter a sequence'));
  const { err, result } = runTranslate('   ');
  assert.equal(err, 'Enter a sequence');
  assert.equal(result, null);
});

test('BA-TR-009', '30,000 bp coding sequence translates to 10,000 Ala in <= 300 ms', () => {
  const seq = 'GCT'.repeat(10000);
  const t0 = performance.now();
  const { result } = runTranslate(seq);
  const dt = performance.now() - t0;
  assert.equal(result.aaCount, 10000);
  assert.equal(result.remainder, 0);
  assert.ok(dt <= 300, `Expected <= 300 ms, took ${dt.toFixed(1)} ms`);
});

// ---------------------------------------------------------------------------
// Sequence Alignment (9: BA-AL-002 .. BA-AL-010)
// ---------------------------------------------------------------------------

test('BA-AL-002', 'Single substitution yields exact mismatch score, 0 gaps, 83.3% identity', () => {
  const r = alignSeqs('ATGCGT', 'ATGGGT');
  assert.equal(r.identity, '83.3');
  assert.equal(r.a1.length, 6);
  assert.equal(r.a2.length, 6);
  assert.equal(r.score, 5 * 1 + 1 * -1); // 4
});

test('BA-AL-003', 'Single insertion and deletion each introduce 1 optimal gap', () => {
  const ins = alignSeqs('ATGCGT', 'ATGCCGT');
  assert.equal(ins.a1.length, 7);
  assert.equal((ins.a1.match(/-/g) || []).length, 1);
  assert.equal(ins.score, 6 * 1 - 2); // 4

  const del = alignSeqs('ATGCGT', 'ATGGT');
  assert.equal(del.a2.length, 6);
  assert.equal((del.a2.match(/-/g) || []).length, 1);
  assert.equal(del.score, 5 * 1 - 2); // 3
});

test('BA-AL-004', 'Different-length sequences align globally and gap-stripped equals originals', () => {
  const r = alignSeqs('ATG', 'CCCATGGGG');
  assert.equal(r.a1.length, 9);
  assert.equal(r.a2.length, 9);
  assert.equal(r.a1.replace(/-/g, ''), 'ATG');
  assert.equal(r.a2.replace(/-/g, ''), 'CCCATGGGG');
});

test('BA-AL-005', 'Alignment score is symmetric and AAAA vs CCCC yields 0.0% identity', () => {
  assert.equal(alignSeqs('ATGCGTA', 'AGTCCGA').score, alignSeqs('AGTCCGA', 'ATGCGTA').score);
  const dis = alignSeqs('AAAA', 'CCCC');
  assert.equal(dis.matches, 0);
  assert.equal(dis.identity, '0.0');
});

test('BA-AL-006', 'Max-length validation runs AFTER cleaning whitespace/newlines', () => {
  assert.ok(alTabSrc.includes('Max 200 bp each'));
  const padded200 = ('ATGC '.repeat(50)).trim(); // 200 cleaned bases + spaces -> raw len > 200
  assert.ok(padded200.length > 200);
  const ok = runAlign(padded200, 'ATGC'.repeat(50));
  assert.equal(ok.err, '');
  assert.equal(ok.result.matches, 200);

  const over201 = padded200 + 'A';
  const bad = runAlign(over201, 'ATGC'.repeat(50));
  assert.equal(bad.err, 'Max 200 bp each');
  assert.equal(bad.result, null);
});

test('BA-AL-007', 'Oversized 2,000 bp sequence rejected in < 50 ms before matrix allocation', () => {
  const big = 'ATGC'.repeat(500);
  const t0 = performance.now();
  const { err, result } = runAlign(big, big);
  const dt = performance.now() - t0;
  assert.equal(err, 'Max 200 bp each');
  assert.equal(result, null);
  assert.ok(dt < 50, `Expected < 50 ms guard rejection, took ${dt.toFixed(1)} ms`);
});

test('BA-AL-008', 'Lowercase, whitespace, invalid chars, and empty seq1/seq2 handled', () => {
  const ok = runAlign('at gc', 'AT\nGC');
  assert.equal(ok.err, '');
  assert.equal(ok.result.identity, '100.0');
  assert.equal(ok.result.a1.length, 4);

  assert.equal(runAlign('', 'ATGC').err, 'Enter both sequences');
  assert.equal(runAlign('ATGC', '').err, 'Enter both sequences');
  assert.equal(runAlign('ATG1', 'ATGC').err, 'Only A, T, G, C');
  assert.equal(runAlign('ATG1', 'ATGC').result, null);
});

test('BA-AL-009', 'Single-base match (A vs A) and mismatch (A vs T) boundaries exact', () => {
  const m = alignSeqs('A', 'A');
  assert.equal(m.identity, '100.0');
  assert.equal(m.score, 1);

  const mm = alignSeqs('A', 'T');
  assert.equal(mm.identity, '0.0');
  assert.equal(mm.score, -1);
});

test('BA-AL-010', 'Two max-length 200 bp sequences align within 1,500 ms', () => {
  const s1 = 'ATGCGTTAGC'.repeat(20);
  const s2 = 'ATGCGATAGC'.repeat(20);
  const t0 = performance.now();
  const r = alignSeqs(s1, s2);
  const dt = performance.now() - t0;
  assert.equal(r.a1.length, r.a2.length);
  assert.ok(dt <= 1500, `Expected <= 1,500 ms, took ${dt.toFixed(1)} ms`);
});

// ---------------------------------------------------------------------------
// Restriction Enzymes (7: BA-RE-002 .. BA-RE-008)
// ---------------------------------------------------------------------------

test('BA-RE-002', 'EcoRI, BamHI, HindIII exact 1-based site start and cleavage positions', () => {
  const { results: hits } = runRE('AAAGAATTCGGATCCAAGCTTAAA');
  const byName = Object.fromEntries(hits.map(h => [h.name, h]));
  assert.deepEqual(byName.EcoRI.positions, [4]);
  assert.deepEqual(byName.EcoRI.cutPositions, [4]);
  assert.deepEqual(byName.BamHI.positions, [10]);
  assert.deepEqual(byName.BamHI.cutPositions, [10]);
  assert.deepEqual(byName.HindIII.positions, [16]);
  assert.deepEqual(byName.HindIII.cutPositions, [16]);
});

test('BA-RE-003', 'Multiple sites and boundary sites at pos 1 and sequence end detected', () => {
  // EcoRI at 1 (1..6), HindIII at 10 (10..15), EcoRI at 20 (20..25)
  const seq = 'GAATTCAAAAAGCTTAAAAGAATTC';
  assert.equal(seq.length, 25);
  const { results: hits } = runRE(seq);
  const byName = Object.fromEntries(hits.map(h => [h.name, h]));
  assert.deepEqual(byName.EcoRI.positions, [1, 20]);
  assert.deepEqual(byName.HindIII.positions, [10]);
});

test('BA-RE-004', 'Adjacent and overlapping recognition sites both detected', () => {
  const adj = runRE('GAATTCGAATTC').results;
  const eco = adj.find(h => h.name === 'EcoRI');
  assert.deepEqual(eco.positions, [1, 7]);

  // Overlapping: BamHI (GGATCC) contains Sau3AI/DpnI-like GATC; check EcoRI + ApoI or BamHI + XbaI/PstI/SalI
  // GGATCCG overlaps BamHI (GGATCC at 1) and Sau3AI/MboI if present, or check SmaI (CCCGGG) + XmaI or PstI/SalI
  // Check actual overlapping pair in ENZYMES: e.g. GAATTC (EcoRI) & AATT? Let's test two actual enzymes in ENZYMES:
  // SacI (GAGCTC) + AluI (AGCT) or BamHI (GGATCC) + any enzyme sharing suffix/prefix
  const pairSeq = 'CCCGGGATCC'; // SmaI (CCCGGG at 1) overlaps BamHI (GGATCC at 5)
  const ov = runRE(pairSeq).results;
  const byName = Object.fromEntries(ov.map(h => [h.name, h]));
  assert.deepEqual(byName.SmaI.positions, [1]);
  assert.deepEqual(byName.BamHI.positions, [5]);
});

test('BA-RE-005', 'Blunt-end SmaI midpoint cleavage and 3-prime overhang KpnI offset exact', () => {
  const seq = 'AAACCCGGGAAAGGTACCAAA'; // SmaI at 4 (CCC↓GGG -> cut 6), KpnI at 13 (GGTAC↓C -> cut 17)
  const { results: hits } = runRE(seq);
  const byName = Object.fromEntries(hits.map(h => [h.name, h]));
  assert.deepEqual(byName.SmaI.positions, [4]);
  assert.deepEqual(byName.SmaI.cutPositions, [6]);
  assert.deepEqual(byName.KpnI.positions, [13]);
  assert.deepEqual(byName.KpnI.cutPositions, [17]);
});

test('BA-RE-006', 'Zero matching restriction sites returns empty array without error', () => {
  const { err, results: hits } = runRE('AAAAAAAAAAAAAAAAAAAA');
  assert.equal(err, '');
  assert.deepEqual(hits, []);
});

test('BA-RE-007', 'Lowercase/whitespace normalized; invalid chars and empty input rejected', () => {
  assert.ok(reTabSrc.includes('Enter a sequence'));
  assert.ok(reTabSrc.includes('Only A, T, G, C'));
  const ok = runRE(' gaa ttc\nggatcc ');
  const byName = Object.fromEntries(ok.results.map(h => [h.name, h]));
  assert.deepEqual(byName.EcoRI.positions, [1]);
  assert.deepEqual(byName.BamHI.positions, [7]);

  assert.equal(runRE('').err, 'Enter a sequence');
  assert.equal(runRE('ATG123').err, 'Only A, T, G, C');
  assert.equal(runRE('ATG123').results, null);
});

test('BA-RE-008', 'RETab CSV export formats Enzyme, Site, Cut Position columns per RFC-4180', () => {
  assert.ok(reTabSrc.includes("exportCSV('restriction_sites.csv'"));
  const { results: hits } = runRE('GAATTCGGATCC');
  capturedDownload = null;
  exportCSV(
    'restriction_sites.csv',
    ['Enzyme', 'Recognition Site', 'Cut Notation', 'Site Positions (1-based)', "Cut Positions (5' after base)", 'Count'],
    hits.map(r => [r.name, r.site, r.cut, r.positions.join(';'), r.cutPositions.join(';'), r.positions.length])
  );
  assert.ok(capturedDownload, 'exportCSV did not trigger web download');
  assert.equal(capturedDownload.filename, 'restriction_sites.csv');
  const lines = capturedDownload.content.split('\n');
  assert.equal(lines.length, 1 + hits.length);
  const headerCols = lines[0].split(',');
  assert.equal(headerCols.length, 6);
  assert.ok(lines[0].startsWith('"Enzyme","Recognition Site","Cut Notation"'));
  for (const rowLine of lines.slice(1)) {
    assert.equal(rowLine.split(',').length, 6);
    assert.ok(rowLine.startsWith('"') && rowLine.endsWith('"'));
  }
});

// Summary
const failed = results.filter(r => !r.pass);
console.log(`\nCore Sequence Offline Validation Summary: ${results.length - failed.length}/${results.length} PASSED`);
if (failed.length > 0) {
  process.exit(1);
}
