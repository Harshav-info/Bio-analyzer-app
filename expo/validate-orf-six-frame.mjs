import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve('App.tsx'), 'utf8');

const codonMatch = src.match(/const CODON_TABLE:\s*Record<string,\s*string>\s*=\s*(\{[\s\S]*?\});/);
const compMatch = src.match(/const COMP:\s*Record<string,\s*string>\s*=\s*(\{[\s\S]*?\});/);
const aaMapMatch = src.match(/const AA_3_TO_1:\s*Record<string,\s*string>\s*=\s*(\{[\s\S]*?\});/);
const orfFnMatch = src.match(/function findSixFrameORFs\([\s\S]*?\r?\n\}(?=\r?\n)/);

if (!codonMatch || !compMatch || !aaMapMatch || !orfFnMatch) {
  throw new Error('Could not extract findSixFrameORFs or tables from App.tsx');
}

const CODON_TABLE = Function(`"use strict"; return (${codonMatch[1]});`)();
const COMP = Function(`"use strict"; return (${compMatch[1]});`)();
const AA_3_TO_1 = Function(`"use strict"; return (${aaMapMatch[1]});`)();
const cleanSeq = (s) => s.toUpperCase().replace(/[^ATGC]/g, '');
const validate = (s) => /^[ATGCatgc\s]*$/.test(s);

function stripTs(code) {
  return code
    .replace(/\):\s*\{\s*orfs:\s*ORFResult\[\]\s*\}\s*\|\s*\{\s*error:\s*string\s*\}\s*\{/g, ') {')
    .replace(/\s+as\s+ORFResult\['frame'\]/g, '')
    .replace(/:\s*ORFResult\[\]/g, '')
    .replace(/:\s*'\+'\s*\|\s*'-'/g, '')
    .replace(/:\s*number\[\]/g, '')
    .replace(/:\s*string/g, '')
    .replace(/new Set<string>\(\)/g, 'new Set()');
}

const findSixFrameORFs = Function(
  'CODON_TABLE', 'AA_3_TO_1', 'COMP', 'cleanSeq', 'validate',
  `"use strict"; ${stripTs(orfFnMatch[0])}; return findSixFrameORFs;`
)(CODON_TABLE, AA_3_TO_1, COMP, cleanSeq, validate);

const rc = (s) => s.split('').map((b) => COMP[b]).join('').split('').reverse().join('');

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

// 1. Existing forward-strand ORF
{
  const res = findSixFrameORFs('ATGGCTTAA');
  const o = res.orfs?.[0];
  const ok = res.orfs?.length === 1 && o.strand === '+' && o.frame === '+1' && o.start === 1 && o.end === 9 && o.len === 9 && o.protein === 'MA' && o.aaLen === 2 && o.codingSeq === 'ATGGCTTAA';
  assert('1. Forward-strand ORF (ATGGCTTAA)', ok,
    `exp +1 1-9 MA (2aa) | got ${o?.frame} ${o?.start}-${o?.end} ${o?.protein} (${o?.aaLen}aa)`);
}

// 2. Reverse-strand ORF: RC of ATGGCTTAA is TTAAGCCAT (len 9, pos 1..9, frame -1, protein MA)
{
  const seq = rc('ATGGCTTAA'); // TTAAGCCAT
  const res = findSixFrameORFs(seq);
  const o = res.orfs?.find((x) => x.strand === '-');
  const ok = res.orfs?.length === 1 && o?.frame === '-1' && o.start === 1 && o.end === 9 && o.len === 9 && o.protein === 'MA' && o.aaLen === 2 && o.codingSeq === 'ATGGCTTAA';
  assert('2. Reverse-strand ORF (TTAAGCCAT -> -1 ATGGCTTAA)', ok,
    `exp -1 1-9 MA 5'->3'=ATGGCTTAA | got ${o?.frame} ${o?.start}-${o?.end} ${o?.protein} ${o?.codingSeq}`);
}

// 3. ORFs in all six reading frames (+1, +2, +3, -1, -2, -3)
{
  // Construct 6 isolated ORFs spaced by non-ATG/non-stop padding 'CCC':
  // Let's place 3 forward ORFs at indices 0 (f+1), 10 (f+2), 20 (f+3)
  // and 3 reverse ORFs such that their RC start indices fall in -1, -2, -3.
  // Total length L = 60 (divisible by 3):
  // On + strand (0-based):
  //   idx 0..8   (0%3=0 -> +1): ATGGCTTAA  (MA)
  //   idx 10..18 (10%3=1 -> +2): ATGCCCTAG (MP)
  //   idx 20..28 (20%3=2 -> +3): ATGGGGTGA (MG)
  // On - strand, rc[k] maps to s[L-1-k]. Place 3 RC ORFs at rc indices 0 (-1), 10 (-2), 20 (-3):
  //   rc[0..8]   (-1): ATGTGGTAA (MW) -> orig idx 51..59 (pos 52..60)
  //   rc[10..18] (-2): ATGTTTTAG (MF) -> orig idx 41..49 (pos 42..50)
  //   rc[20..28] (-3): ATGAAGTGA (MK) -> orig idx 31..39 (pos 32..40)
  const chars = new Array(60).fill('C');
  const write = (pos, str) => { for (let i = 0; i < str.length; i++) chars[pos + i] = str[i]; };
  write(0, 'ATGGCTTAA');
  write(10, 'ATGCCCTAG');
  write(20, 'ATGGGGTGA');
  write(51, rc('ATGTGGTAA'));
  write(41, rc('ATGTTTTAG'));
  write(31, rc('ATGAAGTGA'));
  const seq6 = chars.join('');
  const res = findSixFrameORFs(seq6);
  const frames = new Set(res.orfs?.map((o) => o.frame));
  const hasAll6 = ['+1', '+2', '+3', '-1', '-2', '-3'].every((f) => frames.has(f));
  const checkNeg1 = res.orfs?.find((o) => o.frame === '-1' && o.protein === 'MW' && o.start === 52 && o.end === 60);
  const checkNeg2 = res.orfs?.find((o) => o.frame === '-2' && o.protein === 'MF' && o.start === 42 && o.end === 50);
  const checkNeg3 = res.orfs?.find((o) => o.frame === '-3' && o.protein === 'MK' && o.start === 32 && o.end === 40);
  assert('3. ORFs detected in all 6 frames (+1,+2,+3,-1,-2,-3) with exact coords & proteins',
    hasAll6 && !!checkNeg1 && !!checkNeg2 && !!checkNeg3,
    `frames=[${[...frames].sort().join(',')}] -1:${checkNeg1?.start}-${checkNeg1?.end}(${checkNeg1?.protein}) -2:${checkNeg2?.start}-${checkNeg2?.end}(${checkNeg2?.protein}) -3:${checkNeg3?.start}-${checkNeg3?.end}(${checkNeg3?.protein})`);
}

// 4. Multiple ORFs in one frame (+1)
{
  const res = findSixFrameORFs('ATGGCCTAAATGGGGTGGTGA'); // 1..9 (MA, 9bp) and 10..21 (MGW, 12bp), sorted longest first
  const ok = res.orfs?.length === 2 && res.orfs[0].start === 10 && res.orfs[0].end === 21 && res.orfs[0].protein === 'MGW' &&
    res.orfs[1].start === 1 && res.orfs[1].end === 9 && res.orfs[1].protein === 'MA';
  assert('4. Multiple ORFs in one frame sorted longest-first', ok,
    res.orfs?.map((o) => `${o.frame}:${o.start}-${o.end}:${o.protein}`).join(', '));
}

// 5. Nested start codons (both outer and inner ATG reported independently!)
{
  const res = findSixFrameORFs('ATGGCTATGCCCTAA'); // outer: 1..15 (MAMP, 4aa), inner: 7..15 (MP, 2aa)
  const outer = res.orfs?.find((o) => o.start === 1 && o.end === 15 && o.protein === 'MAMP');
  const inner = res.orfs?.find((o) => o.start === 7 && o.end === 15 && o.protein === 'MP');
  assert('5. Nested start codons detected independently (outer MAMP + inner MP)',
    !!outer && !!inner,
    res.orfs?.map((o) => `${o.frame}:${o.start}-${o.end}:${o.protein}`).join(', '));
}

// 6. All three stop codons (TAA, TAG, TGA)
{
  const rTAA = findSixFrameORFs('ATGTAA').orfs?.[0];
  const rTAG = findSixFrameORFs('ATGTAG').orfs?.[0];
  const rTGA = findSixFrameORFs('ATGTGA').orfs?.[0];
  const ok = rTAA?.protein === 'M' && rTAG?.protein === 'M' && rTGA?.protein === 'M';
  assert('6. All three stop codons (TAA, TAG, TGA)', ok,
    `TAA=${rTAA?.protein}, TAG=${rTAG?.protein}, TGA=${rTGA?.protein}`);
}

// 7. No start codon
{
  const res = findSixFrameORFs('CCCGGGTTTTAA');
  assert('7. No start codon returns 0 ORFs', res.orfs?.length === 0, `count=${res.orfs?.length}`);
}

// 8. No stop codon (incomplete ORF must NOT be invented)
{
  const res = findSixFrameORFs('ATGGCTGGGGGGCCC');
  assert('8. No stop codon returns 0 ORFs (no incomplete ORFs invented)', res.orfs?.length === 0, `count=${res.orfs?.length}`);
}

// 9. ORFs at beginning and end of sequence
{
  const res = findSixFrameORFs('ATGGCTTAA' + 'CCCCCC' + 'ATGCCCTGA'); // 1..9 and 16..24 (len 24)
  const atStart = res.orfs?.some((o) => o.start === 1 && o.end === 9);
  const atEnd = res.orfs?.some((o) => o.start === 16 && o.end === 24);
  assert('9. ORFs at beginning (1-9) and end (16-24)', atStart && atEnd,
    res.orfs?.map((o) => `${o.start}-${o.end}`).join(', '));
}

// 10. Lowercase and whitespace
{
  const res = findSixFrameORFs('  atg gct \n taa  ');
  assert('10. Lowercase and whitespace normalized',
    res.orfs?.length === 1 && res.orfs[0].protein === 'MA' && res.orfs[0].start === 1 && res.orfs[0].end === 9);
}

// 11. Invalid DNA input
{
  const res = findSixFrameORFs('ATGGCUUAA');
  assert('11. Invalid DNA input rejected', 'error' in res, res.error);
}

// 12. Reverse-strand coordinate mapping (shifted inside flanking bases)
{
  // Original: "CC" (pos 1-2) + rc("ATGGCTTAA")="TTAAGCCAT" (pos 3-11) + "GGG" (pos 12-14), L = 14
  // On rc = "CCC" (0-2) + "ATGGCTTAA" (3-11, frame -1) + "GG" (12-13)
  // Expected original coords: start = 14 - 11 = 3, end = 14 - 3 = 11, codingSeq = ATGGCTTAA, original slice = TTAAGCCAT
  const seq = 'CC' + rc('ATGGCTTAA') + 'GGG';
  const res = findSixFrameORFs(seq);
  const o = res.orfs?.find((x) => x.strand === '-');
  const sliceMatches = o && rc(seq.slice(o.start - 1, o.end)) === o.codingSeq;
  assert('12. Reverse-strand coordinate mapping (pos 3-11 in 14bp seq)',
    o?.frame === '-1' && o.start === 3 && o.end === 11 && o.codingSeq === 'ATGGCTTAA' && sliceMatches,
    `exp -1 3-11 | got ${o?.frame} ${o?.start}-${o?.end} sliceRC=${sliceMatches}`);
}

// 13. Protein translation & length (excluding stop codon)
{
  // ATG(M) TGG(W) TTC(F) GAC(D) AAA(K) TAG(Stop) -> 18 bp, 5 aa, protein "MWFDK"
  const res = findSixFrameORFs('ATGTGGTTCGACAAATAG');
  const o = res.orfs?.[0];
  assert('13. Protein translation & length (MWFDK, 18bp, 5aa)',
    o?.protein === 'MWFDK' && o.len === 18 && o.aaLen === 5,
    `got ${o?.protein} len=${o?.len}bp aaLen=${o?.aaLen}`);
}

// 14. Duplicate prevention (palindromic / symmetric sequence)
{
  // Palindromic sequence containing both + and - ORFs: ensure no duplicate (strand,frame,start,end) keys
  const seq = 'ATGGCTTAA' + rc('ATGGCTTAA');
  const res = findSixFrameORFs(seq);
  const keys = res.orfs.map((o) => `${o.strand}:${o.frame}:${o.start}:${o.end}`);
  const uniqueKeys = new Set(keys);
  assert('14. Duplicate prevention (all ORF keys unique)',
    keys.length === uniqueKeys.size && keys.length >= 2,
    `count=${keys.length} unique=${uniqueKeys.size}`);
}

// 15. Short sequences (<6 bp rejected; exact 6 bp accepted)
{
  const r5 = findSixFrameORFs('ATGTA');
  const r6 = findSixFrameORFs('ATGTAA');
  assert('15. Short sequences (<6bp rejected, 6bp ATGTAA accepted)',
    'error' in r5 && r6.orfs?.length === 1 && r6.orfs[0].aaLen === 1,
    `5bp="${r5.error}", 6bp=${r6.orfs?.[0]?.protein}`);
}

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
