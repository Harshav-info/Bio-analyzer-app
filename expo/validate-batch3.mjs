import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve('App.tsx'), 'utf8');

// Extract shared constants & helpers directly from App.tsx
const codonMatch = src.match(/const CODON_TABLE:\s*Record<string,string>\s*=\s*(\{[\s\S]*?\});/);
const compMatch = src.match(/const COMP:\s*Record<string,string>\s*=\s*(\{[\s\S]*?\});/);
const mwMatch = src.match(/const MW_TABLE:\s*Record<string,number>\s*=\s*(\{[\s\S]*?\});/);
if (!codonMatch || !compMatch || !mwMatch) {
  throw new Error('Could not extract CODON_TABLE, COMP, or MW_TABLE from App.tsx');
}

const CODON_TABLE = Function(`"use strict"; return (${codonMatch[1]});`)();
const COMP = Function(`"use strict"; return (${compMatch[1]});`)();
const MW_TABLE = Function(`"use strict"; return (${mwMatch[1]});`)();
const cleanSeq = (s) => s.toUpperCase().replace(/[^ATGC]/g, '');
const validate = (s) => /^[ATGCatgc\s]*$/.test(s);

function stripTsTypes(code) {
  return code
    .replace(/:\s*Record<[^>]+>/g, '')
    .replace(/:\s*\{[^}]+\}(\[\])?/g, '')
    .replace(/:\s*(string|number|boolean|any)(\[\])?/g, '')
    .replace(/\)\s*:\s*[A-Za-z0-9_<>{}|\[\]:;,\s?]+\s*\{/g, ') {');
}

// Extract actual calculation helpers from App.tsx (supports both top-level helpers and pre-refactor inline bodies)
function extractOrFallbackHelpers() {
  const primerFn = src.match(/function designPrimers\([\s\S]*?\n\}/);
  const codonFn = src.match(/function analyzeCodonUsage\([\s\S]*?\n\}/);
  const mwFn = src.match(/function calculateMolecularWeight\([\s\S]*?\n\}/);

  let designPrimers, analyzeCodonUsage, calculateMolecularWeight;

  if (primerFn) {
    const helperBlock = src.match(/function hasSelfDimer\([\s\S]*?function designPrimers\([\s\S]*?\n\}/);
    const code = stripTsTypes(helperBlock ? helperBlock[0] : primerFn[0]);
    designPrimers = Function('cleanSeq', 'validate', 'COMP', `"use strict"; ${code}; return designPrimers;`)(cleanSeq, validate, COMP);
  } else {
    // Baseline: extract exact inline functions from PrimerTab in App.tsx
    const calcTmExpr = src.match(/const calcTm=\(s:string\)=>\{[\s\S]*?\};/)?.[0];
    const gcPctExpr = src.match(/const gcPct=\(s:string\)=>\{[\s\S]*?\};/)?.[0];
    const hasDimerExpr = src.match(/const hasDimer=\(s:string\)=>[^;]+;/)?.[0];
    if (!calcTmExpr || !gcPctExpr || !hasDimerExpr) throw new Error('Could not extract baseline PrimerTab helpers');
    const runner = Function(
      'cleanSeq', 'validate', 'COMP',
      `"use strict";
      ${stripTsTypes(calcTmExpr)}
      ${stripTsTypes(gcPctExpr)}
      ${stripTsTypes(hasDimerExpr)}
      return function designPrimers(seq) {
        const t = seq.trim();
        if (!t) return { error: 'Enter a sequence' };
        if (!validate(t)) return { error: 'Only A, T, G, C' };
        const s = cleanSeq(t);
        if (s.length < 40) return { error: 'Need at least 40 bp' };
        const fwd = s.slice(0, 20);
        const revRC = s.slice(-20).split('').map(b => COMP[b]).join('').split('').reverse().join('');
        return {
          fwd, rev: revRC,
          fwdGC: gcPct(fwd).toFixed(1), revGC: gcPct(revRC).toFixed(1),
          fwdTm: calcTm(fwd).toFixed(1), revTm: calcTm(revRC).toFixed(1),
          ampLen: s.length,
          fwdDimer: hasDimer(fwd), revDimer: hasDimer(revRC),
          heteroDimer: false,
        };
      };`
    )(cleanSeq, validate, COMP);
    designPrimers = runner;
  }

  if (codonFn) {
    const code = stripTsTypes(codonFn[0]);
    analyzeCodonUsage = Function('cleanSeq', 'validate', 'CODON_TABLE', `"use strict"; ${code}; return analyzeCodonUsage;`)(cleanSeq, validate, CODON_TABLE);
  } else {
    // Baseline: extract exact CodonTab calc logic from App.tsx
    const tabMatch = src.match(/function CodonTab\(\)\{[\s\S]*?\n\}/);
    if (!tabMatch) throw new Error('Could not extract CodonTab');
    analyzeCodonUsage = (seq) => {
      const t = seq.trim();
      if (!t) return { error: 'Enter a sequence' };
      if (!validate(t)) return { error: 'Only A, T, G, C' };
      const s = cleanSeq(t);
      if (s.length < 3) return { error: 'Need at least 3 bases' };
      const counts = {};
      let total = 0;
      for (let i = 0; i + 2 < s.length; i += 3) {
        const c = s.slice(i, i + 3);
        counts[c] = (counts[c] || 0) + 1;
        total++;
      }
      const table = Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .map(([codon, count]) => ({ codon, aa: CODON_TABLE[codon] ?? '???', count, pct: ((count / total) * 100).toFixed(1) }));
      return { table, total, remainder: 0 };
    };
  }

  if (mwFn) {
    const code = stripTsTypes(mwFn[0]);
    calculateMolecularWeight = Function('cleanSeq', 'validate', 'MW_TABLE', 'COMP', `"use strict"; ${code}; return calculateMolecularWeight;`)(cleanSeq, validate, MW_TABLE, COMP);
  } else {
    // Baseline: extract exact ssMW/dsMW formulas from MWTab in App.tsx
    const ssLine = src.match(/const ssMW=([^;]+);/)?.[1];
    const dsExpr = src.match(/dsMW:\(([^)]+)\)\.toFixed\(1\)/)?.[1];
    if (!ssLine || !dsExpr) throw new Error('Could not extract baseline MWTab formulas');
    calculateMolecularWeight = Function(
      'cleanSeq', 'validate', 'MW_TABLE',
      `"use strict";
      return function calculateMolecularWeight(seq) {
        const t = seq.trim();
        if (!t) return { error: 'Enter a sequence' };
        if (!validate(t)) return { error: 'Only A, T, G, C' };
        const s = cleanSeq(t);
        if (!s.length) return { error: 'No valid bases' };
        const A = (s.match(/A/g) || []).length, T = (s.match(/T/g) || []).length,
              G = (s.match(/G/g) || []).length, Cb = (s.match(/C/g) || []).length;
        const ssMW = ${ssLine};
        const dsMW = ${dsExpr};
        return { A, T, G, C: Cb, len: s.length, ssMW: ssMW.toFixed(1), dsMW: dsMW.toFixed(1), ssMWNum: ssMW, dsMWNum: dsMW };
      };`
    )(cleanSeq, validate, MW_TABLE);
  }

  return { designPrimers, analyzeCodonUsage, calculateMolecularWeight };
}

const { designPrimers, analyzeCodonUsage, calculateMolecularWeight } = extractOrFallbackHelpers();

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

console.log('=== 1. PRIMER DESIGNER ===');
// 40bp balanced sequence: fwd = ATGCATGCATGCATGCATGC (20bp, 50% GC), tail = GCTAGCTAGCTAGCTAGCTA (20bp, 50% GC -> RC = TAGCTAGCTAGCTAGCTAGC)
const seq40 = 'ATGCATGCATGCATGCATGC' + 'GCTAGCTAGCTAGCTAGCTA';
const p40 = designPrimers(seq40);
const expTm50 = (64.9 + (41 * (10 - 16.4)) / 20).toFixed(1); // 51.8
assert('40bp min valid length & exact 5\'->3\' fwd/rev orientation',
  !p40.error && p40.fwd === 'ATGCATGCATGCATGCATGC' && p40.rev === 'TAGCTAGCTAGCTAGCTAGC' && p40.ampLen === 40 && p40.fwdGC === '50.0' && p40.revGC === '50.0' && p40.fwdTm === expTm50 && p40.revTm === expTm50,
  `fwd=${p40.fwd} rev=${p40.rev} GC=${p40.fwdGC}/${p40.revGC}% Tm=${p40.fwdTm}/${p40.revTm}°C`);

// Long sequence (120bp) with asymmetric ends: high-GC fwd (100% GC) and low-GC rev (0% GC)
const highGCFwd = 'GGGGCCCCGGGGCCCCGGGG'; // 20bp, 100% GC -> Tm = 64.9 + 41*(20-16.4)/20 = 72.3
const lowGCTail = 'ATATATATATATATATATAT'; // 20bp, 0% GC -> RC = ATATATATATATATATATAT, Tm = 64.9 + 41*(0-16.4)/20 = 31.3
const seq120 = highGCFwd + 'ACGT'.repeat(20) + lowGCTail;
const p120 = designPrimers(seq120);
assert('120bp high-GC fwd (100%) & low-GC rev (0%)',
  !p120.error && p120.ampLen === 120 && p120.fwdGC === '100.0' && p120.revGC === '0.0' && p120.fwdTm === '72.3' && p120.revTm === '31.3',
  `fwdGC=${p120.fwdGC}% fwdTm=${p120.fwdTm}°C revGC=${p120.revGC}% revTm=${p120.revTm}°C`);

// Lowercase + whitespace
const pWS = designPrimers('  atgc atgc atgc atgc atgc\n' + 'gcta gcta gcta gcta gcta  ');
assert('Lowercase + whitespace normalized',
  !pWS.error && pWS.fwd === p40.fwd && pWS.rev === p40.rev && pWS.ampLen === 40,
  `ampLen=${pWS.ampLen}`);

// Too short (<40bp), empty, invalid
assert('Too short (39bp) rejected', designPrimers('A'.repeat(39)).error === 'Need at least 40 bp', designPrimers('A'.repeat(39)).error);
assert('Empty rejected', !!designPrimers('   ').error, designPrimers('   ').error);
assert('Invalid chars rejected', !!designPrimers('ATGCN'.repeat(10)).error, designPrimers('ATGCN'.repeat(10)).error);

// Complementary dimer tests (the critical scientific check!)
// 1. Homopolymer poly-A (20 A's) cannot self-pair -> MUST NOT flag dimer
const polyASeq = 'A'.repeat(20) + 'ACGT'.repeat(5) + 'C'.repeat(20);
const pPoly = designPrimers(polyASeq);
assert('Homopolymer poly-A / poly-G does NOT false-positive as self-dimer',
  pPoly.fwdDimer === false && pPoly.revDimer === false,
  `fwdDimer=${pPoly.fwdDimer} revDimer=${pPoly.revDimer}`);

// 2. Palindromic 6bp self-complementary site (GAATTC inside non-repetitive primer) -> MUST flag self-dimer
const palFwd = 'ACTGCTGAATTCAGCGTCAA'; // contains GAATTC (RC=GAATTC), no 4bp direct repeat
const safeTail = 'ACGTCCAGTCAAACCCCTTT'; // RC = AAAGGGGTTTGACTGGACGT
const pPal = designPrimers(palFwd + 'A'.repeat(10) + safeTail);
assert('Palindromic self-complementary primer (GAATTC) detected as self-dimer',
  pPal.fwdDimer === true,
  `fwdDimer=${pPal.fwdDimer}`);

// 3. Hairpin / inverted repeat (ATGCGA ... TCGCAT where RC(ATGCGA)=TCGCAT) -> MUST flag self-dimer/hairpin
const hairpinFwd = 'ATGCGAAAAATCGCATCCCC';
const pHairpin = designPrimers(hairpinFwd + 'C'.repeat(10) + safeTail);
assert('Inverted-repeat hairpin (ATGCGA...TCGCAT) detected',
  pHairpin.fwdDimer === true,
  `fwdDimer=${pHairpin.fwdDimer}`);

// 4. Heterodimer: fwd and rev share >=6bp reverse-complementary region
// fwd starts with GACTAG -> RC(GACTAG) = CTAGTC; so rev containing CTAGTC (meaning template tail contains RC(CTAGTC)=GACTAG) forms a 6bp heterodimer!
const heteroFwd = 'GACTAGAAACCCAAACCCAA';
const heteroTail = 'TTTGGGTTTGGGGACTAGTT'; // rev = AACTAGTCCCCAAACCCAAA -> contains CTAGTC (RC of GACTAG)
const pHetero = designPrimers(heteroFwd + 'A'.repeat(10) + heteroTail);
assert('Heterodimer (fwd-rev 6bp complementarity) detected',
  pHetero.heteroDimer === true,
  `heteroDimer=${pHetero.heteroDimer}`);

console.log('\n=== 2. CODON USAGE ===');
const NCBI_STD_CODE = {
  TTT:'Phe',TTC:'Phe',TTA:'Leu',TTG:'Leu',TCT:'Ser',TCC:'Ser',TCA:'Ser',TCG:'Ser',
  TAT:'Tyr',TAC:'Tyr',TAA:'Stop',TAG:'Stop',TGT:'Cys',TGC:'Cys',TGA:'Stop',TGG:'Trp',
  CTT:'Leu',CTC:'Leu',CTA:'Leu',CTG:'Leu',CCT:'Pro',CCC:'Pro',CCA:'Pro',CCG:'Pro',
  CAT:'His',CAC:'His',CAA:'Gln',CAG:'Gln',CGT:'Arg',CGC:'Arg',CGA:'Arg',CGG:'Arg',
  ATT:'Ile',ATC:'Ile',ATA:'Ile',ATG:'Met',ACT:'Thr',ACC:'Thr',ACA:'Thr',ACG:'Thr',
  AAT:'Asn',AAC:'Asn',AAA:'Lys',AAG:'Lys',AGT:'Ser',AGC:'Ser',AGA:'Arg',AGG:'Arg',
  GTT:'Val',GTC:'Val',GTA:'Val',GTG:'Val',GCT:'Ala',GCC:'Ala',GCA:'Ala',GCG:'Ala',
  GAT:'Asp',GAC:'Asp',GAA:'Glu',GAG:'Glu',GGT:'Gly',GGC:'Gly',GGA:'Gly',GGG:'Gly',
};
const all64Seq = Object.keys(NCBI_STD_CODE).join('');
const c64 = analyzeCodonUsage(all64Seq);
const all64Ok = !c64.error && c64.total === 64 && c64.table.length === 64 &&
  c64.table.every((r) => r.count === 1 && r.aa === NCBI_STD_CODE[r.codon] && r.pct === ((1 / 64) * 100).toFixed(1));
assert('All 64 standard codons translated & counted (1/64 = 1.6% each)', all64Ok, `total=${c64.total} unique=${c64.table?.length}`);

// Repeated codons + synonymous Leu codons (TTA, TTG, CTT) + start + stop
const cRep = analyzeCodonUsage('ATGATGTTATTGCTTTAA'); // 6 codons: ATG(2,33.3%), TTA(1), TTG(1), CTT(1), TAA(1)
assert('Repeated codons, synonymous AA (Leu), start & stop frequencies',
  cRep.total === 6 && cRep.table[0].codon === 'ATG' && cRep.table[0].count === 2 && cRep.table[0].pct === '33.3' &&
  cRep.table.some((r) => r.codon === 'TAA' && r.aa === 'Stop' && r.pct === '16.7'),
  `total=${cRep.total} top=${cRep.table[0]?.codon}:${cRep.table[0]?.pct}%`);

// Incomplete trailing bases (10bp = 3 complete codons + 1 trailing base)
const cRem = analyzeCodonUsage('ATGGCTTAAG');
assert('Incomplete trailing base excluded from total & reported as remainder=1',
  cRem.total === 3 && cRem.remainder === 1,
  `total=${cRem.total} remainder=${cRem.remainder}`);

// Lowercase + whitespace
const cWS = analyzeCodonUsage('atg gct\ntaa');
assert('Codon usage lowercase + whitespace', cWS.total === 3 && cWS.table.length === 3, `total=${cWS.total}`);

// Invalid / short / empty
assert('Codon usage <3bp rejected', analyzeCodonUsage('AT').error === 'Need at least 3 bases', analyzeCodonUsage('AT').error);
assert('Codon usage empty rejected', !!analyzeCodonUsage('').error, analyzeCodonUsage('').error);
assert('Codon usage invalid chars rejected', !!analyzeCodonUsage('AUG').error, analyzeCodonUsage('AUG').error);

// UI discloses sequence-only (not species reference)
const codonDisclosesSeqOnly = /submitted sequence|sequence-only|not species/i.test(src);
assert('CodonTab UI clarifies sequence-only frequencies (not species reference)', codonDisclosesSeqOnly,
  codonDisclosesSeqOnly ? 'disclosed' : 'BUG: ambiguous description does not clarify sequence-only vs species reference');

console.log('\n=== 3. MOLECULAR WEIGHT ===');
// Independent unmodified (5'-OH, 3'-OH) linear DNA calculator
const EXP_MW = { A: 313.21, T: 304.19, G: 329.21, C: 289.18 };
function independentMW(seq) {
  const s = cleanSeq(seq);
  const cnt = (b) => (s.match(new RegExp(b, 'g')) || []).length;
  const A = cnt('A'), T = cnt('T'), G = cnt('G'), C = cnt('C');
  const ss = A * EXP_MW.A + T * EXP_MW.T + G * EXP_MW.G + C * EXP_MW.C - 61.96;
  // Complement: A->T, T->A, G->C, C->G
  const comp = T * EXP_MW.A + A * EXP_MW.T + C * EXP_MW.G + G * EXP_MW.C - 61.96;
  return { len: s.length, ss: ss.toFixed(1), ds: (ss + comp).toFixed(1) };
}

const mwCases = [
  { name: 'Poly-A 10bp (asymmetric dsDNA)', seq: 'AAAAAAAAAA' },
  { name: 'Poly-T 10bp (asymmetric dsDNA)', seq: 'TTTTTTTTTT' },
  { name: 'Poly-G 10bp (asymmetric dsDNA)', seq: 'GGGGGGGGGG' },
  { name: 'Poly-C 10bp (asymmetric dsDNA)', seq: 'CCCCCCCCCC' },
  { name: 'Balanced ATGC (4bp)', seq: 'ATGC' },
  { name: 'Asymmetric mixed (GGGAAAC)', seq: 'GGGAAAC' },
  { name: 'Lowercase + whitespace (ggga\\naac)', seq: 'ggga\naac' },
  { name: 'Single base (A)', seq: 'A' },
];
for (const c of mwCases) {
  const exp = independentMW(c.seq);
  const got = calculateMolecularWeight(c.seq);
  const ok = !got.error && got.len === exp.len && got.ssMW === exp.ss && got.dsMW === exp.ds;
  assert(c.name, ok, `expected ss=${exp.ss}/ds=${exp.ds} Da | actual ss=${got.ssMW}/ds=${got.dsMW} Da`);
}
assert('MW empty rejected', !!calculateMolecularWeight('  ').error, calculateMolecularWeight('  ').error);
assert('MW invalid chars rejected', !!calculateMolecularWeight('ATUG').error, calculateMolecularWeight('ATUG').error);

const mwDisclosesAssumptions = /5['’]-OH|anhydrous|unmodified/i.test(src);
assert('MWTab UI discloses approximate unmodified 5\'-OH/3\'-OH DNA assumptions', mwDisclosesAssumptions,
  mwDisclosesAssumptions ? 'disclosed' : 'BUG: chemical assumptions (unmodified 5\'-OH/3\'-OH) not disclosed');

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
