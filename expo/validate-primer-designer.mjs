import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve('App.tsx'), 'utf8');

const compMatch = src.match(/const COMP:\s*Record<string,\s*string>\s*=\s*(\{[\s\S]*?\});/);
const primerBlockMatch = src.match(/const PRIMER_THRESHOLDS\s*=\s*\{[\s\S]*?\r?\nfunction designPrimers[\s\S]*?\r?\n\}(?=\r?\n\r?\nfunction PrimerTab)/);

if (!compMatch || !primerBlockMatch) {
  throw new Error('Could not extract Primer Designer functions from App.tsx');
}

const COMP = Function(`"use strict"; return (${compMatch[1]});`)();
const cleanSeq = (s) => s.toUpperCase().replace(/[^ATGC]/g, '');
const validate = (s) => /^[ATGCatgc\s]*$/.test(s);

// Strip TypeScript annotations cleanly using a targeted replacer
function stripTs(code) {
  return code
    .replace(/\):\s*'Good'\s*\|\s*'Weak'\s*\|\s*'Excessive'\s*\{/g, ') {')
    .replace(/\):\s*\{\s*candidate\?:\s*PrimerCandidate;\s*rejectReason\?:\s*string\s*\}\s*\{/g, ') {')
    .replace(/\):\s*\r?\n\s*\|\s*\{\s*error:\s*string\s*\}\s*\r?\n\s*\|\s*\{[\s\S]*?\}\s*\{/g, ') {')
    .replace(/\):\s*(string|number|boolean)\s*\{/g, ') {')
    .replace(/:\s*'forward'\s*\|\s*'reverse'/g, '')
    .replace(/:\s*PrimerCandidate(\[\])?/g, '')
    .replace(/:\s*PrimerPair(\[\])?/g, '')
    .replace(/:\s*Record<string,\s*number>/g, '')
    .replace(/:\s*(string|number|boolean)(\[\])?/g, '')
    .replace(/new Set<string>\(/g, 'new Set(');
}

const helpers = Function(
  'COMP', 'cleanSeq', 'validate',
  `"use strict";
  ${stripTs(primerBlockMatch[0])}
  return {
    PRIMER_THRESHOLDS, revCompDNA, calcPrimerTm, getMaxHomopolymer,
    getGCClampStatus, hasSelfDimer, hasPotentialHairpin, hasHeteroDimer,
    evaluatePrimerCandidate, designPrimers
  };`
)(COMP, cleanSeq, validate);

const {
  PRIMER_THRESHOLDS, revCompDNA, calcPrimerTm, getMaxHomopolymer,
  getGCClampStatus, hasSelfDimer, hasPotentialHairpin, hasHeteroDimer,
  evaluatePrimerCandidate, designPrimers,
} = helpers;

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

// Well-behaved 100bp synthetic template with ~55% GC ends, good 3' clamps, no homopolymers >=4
const template100 =
  'GCTAGCATGCTCGATGCTGCTAGCTAGTCGAT' + // 32bp
  'AGTCAGTCAGTCAGTCAGTCAGTCAGTCAGTCAGTC' + // 36bp
  'CGATCGATCGATGCAGTCGATGCTAGCTAGCG'; // 32bp (total 100bp)

const r100 = designPrimers(template100);

// 1. Forward primer orientation (must match template slice 5'->3' at start..end)
{
  const f = r100.bestPair?.fwd;
  const ok = !!f && template100.slice(f.start - 1, f.end) === f.seq;
  assert('1. Forward primer 5\'->3\' orientation matches template slice', ok,
    f ? `pos ${f.start}-${f.end} seq=${f.seq}` : 'no bestPair');
}

// 2. Reverse primer orientation (must equal reverse complement of template slice at start..end)
{
  const r = r100.bestPair?.rev;
  const ok = !!r && revCompDNA(template100.slice(r.start - 1, r.end)) === r.seq;
  assert('2. Reverse primer 5\'->3\' orientation equals RC of template slice', ok,
    r ? `pos ${r.start}-${r.end} seq=${r.seq}` : 'no bestPair');
}

// 3. Sliding-window candidate generation (evaluates multiple positions & lengths 18..25)
{
  const ok = r100.evaluatedFwd > 50 && r100.evaluatedRev > 50 && r100.alternatives.length >= 1;
  assert('3. Sliding-window generates multiple candidates & alternative pairs', ok,
    `evaluatedFwd=${r100.evaluatedFwd}, evaluatedRev=${r100.evaluatedRev}, alternatives=${r100.alternatives?.length}`);
}

// 4. Minimum and maximum primer lengths (18..25 bp)
{
  const allPairs = r100.bestPair ? [r100.bestPair, ...r100.alternatives] : [];
  const inBounds = allPairs.length > 0 && allPairs.every(
    (p) => p.fwd.length >= 18 && p.fwd.length <= 25 && p.rev.length >= 18 && p.rev.length <= 25
  );
  assert('4. Primer lengths constrained to 18-25 bp', inBounds,
    `thresholds=${PRIMER_THRESHOLDS.minLen}-${PRIMER_THRESHOLDS.maxLen}, best=${r100.bestPair?.fwd.length}/${r100.bestPair?.rev.length} bp`);
}

// 5. GC percentage exact calculation
{
  const ev = evaluatePrimerCandidate('GCGCATATGCGCATATGCGC', 'forward', 1, 20); // 12 GC / 20 = 60.0%
  assert('5. GC percentage exact (12/20 = 60.0%)', Math.abs(ev.candidate.gc - 60) < 1e-9,
    `gc=${ev.candidate.gc}%`);
}

// 6. Tm calculation (Basic formula: 64.9 + 41*(G+C - 16.4)/N)
{
  const seq22 = 'GCTAGCATGCTCGATGCTGCTA'; // count G+C independently
  const gcCount = (seq22.match(/[GC]/g) || []).length;
  const expTm = 64.9 + (41 * (gcCount - 16.4)) / seq22.length;
  const gotTm = calcPrimerTm(seq22);
  assert('6. Basic Tm calculation exact', Math.abs(gotTm - expTm) < 1e-9,
    `exp=${expTm.toFixed(2)}°C got=${gotTm.toFixed(2)}°C`);
}

// 7. Tm difference between a pair
{
  const bp = r100.bestPair;
  const expDelta = Number(Math.abs(bp.fwd.tm - bp.rev.tm).toFixed(2));
  assert('7. Pair ΔTm matches |fwd.tm - rev.tm| and prefers ≤2°C',
    bp.deltaTm === expDelta && bp.deltaTm <= 2.0,
    `deltaTm=${bp.deltaTm}°C (exp ${expDelta}°C)`);
}

// 8. Homopolymer detection (flags >=4 identical bases, allows <=3)
{
  const run5 = getMaxHomopolymer('ATGCAAAAATGCTAGCTAGC');
  const run3 = getMaxHomopolymer('ATGAAATGCAAAGCTAGCTA');
  const ev5 = evaluatePrimerCandidate('ATGCAAAAATGCTAGCTAGC', 'forward', 1, 20);
  const ev3 = evaluatePrimerCandidate('ATGAAATGCAAAGCTAGCTA', 'forward', 1, 20);
  assert('8. Homopolymer detection (5× flagged, 3× not flagged)',
    run5 === 5 && ev5.candidate.hasHomopolymer === true && run3 === 3 && ev3.candidate.hasHomopolymer === false,
    `5×:${ev5.candidate.hasHomopolymer}, 3×:${ev3.candidate.hasHomopolymer}`);
}

// 9. GC clamp detection (Good / Weak / Excessive)
{
  const good = getGCClampStatus('ATGCATGCATGCATGATATG'); // ends G, last 5 = ATATG (1 GC) -> Good
  const weak = getGCClampStatus('ATGCATGCATGCATGATATA'); // ends A -> Weak
  const exc  = getGCClampStatus('ATGCATGCATGCATGGGGGC'); // last 5 = GGGGC (5 GC) -> Excessive
  assert('9. 3\' GC clamp classification (Good, Weak, Excessive)',
    good === 'Good' && weak === 'Weak' && exc === 'Excessive',
    `good=${good}, weak=${weak}, exc=${exc}`);
}

// 10. Self-complementarity detection (6bp palindrome GAATTC flagged; poly-A not flagged)
{
  const pal = hasSelfDimer('ACTGCTGAATTCAGCGTCAA', 6);
  const nonPal = hasSelfDimer('AAAAAAAAAAAAAAAAAAAA', 6);
  assert('10. Self-complementarity detects 6bp palindrome, ignores poly-A',
    pal === true && nonPal === false,
    `pal=${pal}, polyA=${nonPal}`);
}

// 11. Potential hairpin warning (4bp inverted-repeat stem + >=3nt loop)
{
  // Stem ATGC (0..3), loop AAAA (4..7, len 4 >= 3), RC(ATGC)=GCAT (8..11) -> hairpin!
  const hp = hasPotentialHairpin('ATGCAAAAGCATCCCTTTGG', 4, 3);
  const noHp = hasPotentialHairpin('AAACCCAAACCCAAACCCAA', 4, 3);
  assert('11. Potential hairpin detects 4bp stem + ≥3nt loop',
    hp === true && noHp === false,
    `hairpin=${hp}, noHairpin=${noHp}`);
}

// 12. Potential heterodimer warning (6bp overlap OR 3'-end 4bp complementarity)
{
  const hd6 = hasHeteroDimer('GACTAGAAACCCAAACCCAA', 'AACTAGTCCCCAAACCCAAA', 6); // GACTAG <-> CTAGTC
  const hd3 = hasHeteroDimer('AAACCCAAACCCAAAAGCTA', 'GGGTTTGGGTTTGGTAGCTT', 6); // 3' end GCTA -> RC TAGC in rev
  const noHd = hasHeteroDimer('AAAAAAAAAAAAAAAAAAAA', 'AAAAAAAAAAAAAAAAAAAA', 6);
  assert('12. Potential heterodimer detects 6bp & 3\'-4bp complementarity',
    hd6 === true && hd3 === true && noHd === false,
    `6bp=${hd6}, 3'-4bp=${hd3}, none=${noHd}`);
}

// 13. Invalid DNA input rejected
{
  const rInv = designPrimers('ATGCN'.repeat(12));
  assert('13. Invalid DNA input rejected', rInv.error === 'Only A, T, G, C', rInv.error);
}

// 14. Lowercase and whitespace handling
{
  const rWS = designPrimers(template100.toLowerCase().replace(/(.{20})/g, '$1 \n'));
  assert('14. Lowercase + whitespace yields identical best pair',
    rWS.bestPair?.fwd.seq === r100.bestPair?.fwd.seq && rWS.bestPair?.rev.seq === r100.bestPair?.rev.seq,
    `fwd=${rWS.bestPair?.fwd.seq}`);
}

// 15. No suitable candidate handling (all-AT 0% GC sequence -> must NOT invent a pair)
{
  const rNone = designPrimers('AT'.repeat(40));
  assert('15. No suitable candidate returns bestPair=null + clear message & rejection summary',
    !('error' in rNone) && rNone.bestPair === null && !!rNone.noSuitableMessage && rNone.rejectedSummary.length > 0,
    `${rNone.noSuitableMessage} | reasons=${rNone.rejectedSummary?.join(', ')}`);
}

// 16. Candidate ranking & deterministic tie-breaking
{
  const runA = designPrimers(template100);
  const runB = designPrimers(template100);
  const scoresMonotonic = runA.alternatives.every(
    (alt, i) => (i === 0 ? runA.bestPair.pairScore : runA.alternatives[i - 1].pairScore) <= alt.pairScore
  );
  const deterministic = JSON.stringify(runA) === JSON.stringify(runB);
  assert('16. Ranking is non-decreasing by penalty score & 100% deterministic',
    scoresMonotonic && deterministic,
    `bestScore=${runA.bestPair.pairScore}, altScores=[${runA.alternatives.map((a) => a.pairScore).join(',')}]`);
}

// 17. Short input sequence handling (<40bp rejected)
{
  const rShort = designPrimers('ATGC'.repeat(9)); // 36bp
  assert('17. Short sequence (<40bp) rejected', rShort.error === 'Need at least 40 bp', rShort.error);
}

// 18. No duplicate candidates/pairs in output
{
  const allPairs = [r100.bestPair, ...r100.alternatives];
  const pairKeys = allPairs.map((p) => `${p.fwd.seq}|${p.rev.seq}`);
  assert('18. No duplicate primer pairs in best + alternatives',
    pairKeys.length === new Set(pairKeys).size,
    `total=${pairKeys.length} unique=${new Set(pairKeys).size}`);
}

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
