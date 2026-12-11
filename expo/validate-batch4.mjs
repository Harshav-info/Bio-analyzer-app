import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve('App.tsx'), 'utf8');

function stripTs(code) {
  return code
    .replace(/\):\s*\{[^}]+\}\s*\{/g, ') {')
    .replace(/\):\s*(FastaSeq\[\]|MutRes\[\]|PDBAtom\[\]|string|number|boolean|any)\s*\{/g, ') {')
    .replace(/:\s*Record<[^>]+>/g, '')
    .replace(/:\s*FastaSeq\[\]/g, '')
    .replace(/:\s*FastaSeq\['type'\]/g, '')
    .replace(/:\s*MutRes\[\]/g, '')
    .replace(/:\s*MutRes\b/g, '')
    .replace(/:\s*SDFAtom\[\]/g, '')
    .replace(/:\s*SDFBond\[\]/g, '')
    .replace(/:\s*PDBAtom\[\]/g, '')
    .replace(/:\s*(string|number|boolean|any)(\[\])?/g, '')
    .replace(/new Set<string>\(\)/g, 'new Set()');
}

// Extract actual constants & functions from App.tsx
const aaMapMatch = src.match(/const AA_CODES_MAP:\s*Record<string,\s*string>\s*=\s*(\{[\s\S]*?\});/);
const bulkMatch = src.match(/const RESIDUE_BULK:\s*Record<string,\s*number>\s*=\s*(\{[\s\S]*?\});/);
const parsePDBResMatch = src.match(/function parsePDBResidues\([\s\S]*?\n\}/);
const applyMutMatch = src.match(/function applyMutation\([\s\S]*?\n\}/);
const parseSDFMatch = src.match(/function parseSDF\([\s\S]*?\n\}/);
const parsePDBMatch = src.match(/function parsePDB\([\s\S]*?\n\}/);
const parseFastaMatch = src.match(/function parseFasta\([\s\S]*?\n\}/);
const buildDockMatch = src.match(/function buildDockingHTML\([\s\S]*?<\/html>`;\r?\n\}/);

if (!aaMapMatch || !bulkMatch || !parsePDBResMatch || !applyMutMatch || !parseSDFMatch || !parsePDBMatch || !parseFastaMatch || !buildDockMatch) {
  throw new Error('Could not extract one or more Batch 4 functions from App.tsx');
}

const AA_CODES_MAP = Function(`"use strict"; return (${aaMapMatch[1]});`)();
const RESIDUE_BULK = Function(`"use strict"; return (${bulkMatch[1]});`)();
const parsePDBResidues = Function('AA_CODES_MAP', `"use strict"; ${stripTs(parsePDBResMatch[0])}; return parsePDBResidues;`)(AA_CODES_MAP);
const applyMutation = Function('AA_CODES_MAP', 'RESIDUE_BULK', `"use strict"; ${stripTs(applyMutMatch[0])}; return applyMutation;`)(AA_CODES_MAP, RESIDUE_BULK);
const parseSDF = Function(`"use strict"; ${stripTs(parseSDFMatch[0])}; return parseSDF;`)();
const parsePDB = Function(`"use strict"; ${stripTs(parsePDBMatch[0])}; return parsePDB;`)();
const parseFasta = Function(`"use strict"; ${stripTs(parseFastaMatch[0])}; return parseFasta;`)();
const buildDockingHTML = Function(`"use strict"; ${stripTs(buildDockMatch[0])}; return buildDockingHTML;`)();

// Optional extracted helpers (present after fixes)
const polarityFnMatch = src.match(/function getPolarityChange\([\s\S]*?\n\}/);
const polarityMapMatch = src.match(/const AA_POLARITY:\s*Record<string,\s*string>\s*=\s*(\{[\s\S]*?\});/);
const getPolarityChange = (polarityFnMatch && polarityMapMatch)
  ? Function('AA_POLARITY', `"use strict"; ${stripTs(polarityFnMatch[0])}; return getPolarityChange;`)(Function(`"use strict"; return (${polarityMapMatch[1]});`)())
  : null;

const fastaStatsMatch = src.match(/function computeFastaStats\([\s\S]*?\n\}/);
const computeFastaStats = fastaStatsMatch
  ? Function(`"use strict"; ${stripTs(fastaStatsMatch[0])}; return computeFastaStats;`)()
  : (seqs) => ({
      total: seqs.length,
      dna: seqs.filter((s) => s.type === 'DNA').length,
      rna: seqs.filter((s) => s.type === 'RNA').length,
      protein: seqs.filter((s) => s.type === 'Protein').length,
      avgGC: (seqs.filter((s) => s.gc > 0).reduce((a, s) => a + s.gc, 0) / Math.max(1, seqs.filter((s) => s.gc > 0).length)).toFixed(1),
      gcBuckets: Array.from({ length: 5 }, (_, i) => ({
        label: `${i * 20}-${i * 20 + 20}%`,
        count: seqs.filter((s) => s.gc >= i * 20 && s.gc < (i + 1) * 20).length,
      })),
    });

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

// Helper to build valid fixed-width PDB ATOM lines
function pdbAtom(serial, name, resName, chain, resSeq, x, y, z) {
  return (
    'ATOM  ' +
    String(serial).padStart(5) + ' ' +
    name.padEnd(4) + ' ' +
    resName.padStart(3) + ' ' +
    (chain || ' ') +
    String(resSeq).padStart(4) + '    ' +
    x.toFixed(3).padStart(8) +
    y.toFixed(3).padStart(8) +
    z.toFixed(3).padStart(8) +
    '  1.00 20.00           C'
  );
}

console.log('=== 1. MUTANT VIEWER ===');
const multiChainPDB = [
  pdbAtom(1, 'N ', 'ALA', 'A', 10, 1.0, 2.0, 3.0),
  pdbAtom(2, 'CA', 'ALA', 'A', 10, 2.0, 2.5, 3.0),
  pdbAtom(3, 'CB', 'ALA', 'A', 10, 2.5, 3.5, 3.5),
  pdbAtom(4, 'CA', 'GLY', 'A', 25, 5.0, 6.0, 7.0), // non-contiguous numbering (10 -> 25)
  pdbAtom(5, 'CA', 'TRP', 'B', 10, 10.0, 11.0, 12.0), // second chain, same resSeq 10
  pdbAtom(6, 'CA', 'UNK', 'B', 11, 13.0, 14.0, 15.0), // non-standard residue ignored
].join('\n');

const resList = parsePDBResidues(multiChainPDB);
assert('Multi-chain & non-contiguous PDB parsing (ignores non-standard UNK)',
  resList.length === 3 && resList[0].chain === 'A' && resList[0].resSeq === 10 && resList[1].resSeq === 25 && resList[2].chain === 'B',
  JSON.stringify(resList));

const blankChainPDB = [
  pdbAtom(1, 'CA', 'ALA', ' ', 1, 1.0, 2.0, 3.0),
  pdbAtom(2, 'CB', 'ALA', ' ', 1, 2.0, 3.0, 4.0),
].join('\n');
const blankRes = parsePDBResidues(blankChainPDB);
const mutBlank = applyMutation(blankChainPDB, blankRes[0], 'TRP', 1.0);
assert('Mutation handles blank chain ID (no silent no-op)',
  blankRes.length === 1 && mutBlank !== blankChainPDB,
  mutBlank === blankChainPDB ? 'BUG: blank chain mismatch (" " !== "") causes silent no-op' : 'coordinates updated');

// Valid substitution changes target residue only, leaving other chains/residues untouched
const mutValid = applyMutation(multiChainPDB, resList[0], 'TRP', 1.0);
const origLines = multiChainPDB.split('\n');
const mutLines = mutValid.split('\n');
assert('Mutation alters only selected chain/residue (first residue, chain A:10)',
  mutLines[2] !== origLines[2] && mutLines[3] === origLines[3] && mutLines[4] === origLines[4],
  `A:10 CB changed=${mutLines[2] !== origLines[2]}, A:25 unchanged=${mutLines[3] === origLines[3]}, B:10 unchanged=${mutLines[4] === origLines[4]}`);

// Last residue mutation
const mutLast = applyMutation(multiChainPDB, resList[2], 'GLY', 1.0);
assert('Mutation at last residue (chain B:10) alters only B:10',
  mutLast.split('\n')[4] !== origLines[4] && mutLast.split('\n')[1] === origLines[1],
  'isolated to B:10');

// t=0 returns identical wild-type
assert('t=0 returns exact wild-type PDB', applyMutation(multiChainPDB, resList[0], 'TRP', 0) === multiChainPDB);

// Invalid residue position & invalid amino acid code
assert('Invalid residue position leaves PDB unchanged',
  applyMutation(multiChainPDB, { chain: 'Z', resSeq: 999, resName: 'ALA' }, 'TRP', 1.0) === multiChainPDB);
assert('Invalid target amino acid code rejected (no mutation applied)',
  applyMutation(multiChainPDB, resList[0], 'ZZZ', 1.0) === multiChainPDB,
  applyMutation(multiChainPDB, resList[0], 'ZZZ', 1.0) === multiChainPDB ? 'rejected' : 'BUG: invalid AA mutated coords using fallback bulk 0.8');

// Malformed PDB
assert('Malformed/empty PDB returns 0 residues', parsePDBResidues('NOT A PDB\nATOM bad line').length === 0);

// Polarity calculation (must be based on actual AA properties, NOT hardcoded morphT > 0.5)
if (getPolarityChange) {
  const samePol = getPolarityChange('ALA', 'VAL'); // Nonpolar -> Nonpolar
  const diffPol = getPolarityChange('ALA', 'ARG'); // Nonpolar -> Charged/Polar
  assert('Polarity change computed from actual AA properties (ALA->VAL Same, ALA->ARG Changed)',
    samePol.changed === false && diffPol.changed === true,
    `ALA->VAL: ${samePol.label} | ALA->ARG: ${diffPol.label}`);
} else {
  assert('Polarity change computed from actual AA properties (not hardcoded morphT > 0.5)', false,
    'BUG: hardcoded morphT > 0.5 ? "Changed" : "Same"');
}

// Visual demonstration disclosure (no fake Ångström Sidechain Δ claim)
const mutantHasFakeAngstrom = /Sidechain Δ/.test(src);
assert('MutantViewer labels itself as visual demo without fake Sidechain Δ Å claim',
  !mutantHasFakeAngstrom && /visual/i.test(src),
  mutantHasFakeAngstrom ? 'BUG: displays arbitrary morphT*bulk*2.5 as "Sidechain Δ ... Å"' : 'honestly labeled');

console.log('\n=== 2. LIGAND DOCKING ===');
const validSDF = [
  'ethanol',
  '  test',
  '',
  '  3  2  0  0  0  0  0  0  0  0999 V2000',
  '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    1.5400    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    2.0400    1.2100    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0',
  '  1  2  1  0  0  0  0',
  '  2  3  1  0  0  0  0',
  'M  END',
].join('\n');
const sdfOk = parseSDF(validSDF);
assert('Valid SDF parsed (3 atoms, 2 bonds, elements C,C,O)',
  sdfOk.atoms.length === 3 && sdfOk.bonds.length === 2 && sdfOk.atoms[2].element === 'O',
  `atoms=${sdfOk.atoms.length} bonds=${sdfOk.bonds.length}`);

// CRLF Windows SDF
const sdfCRLF = parseSDF(validSDF.replace(/\n/g, '\r\n'));
assert('CRLF Windows SDF parsed cleanly', sdfCRLF.atoms.length === 3 && sdfCRLF.bonds.length === 2);

// Missing Y/Z coordinate in SDF must be rejected (not pushed as NaN)
const badCoordSDF = [
  'bad', '', '',
  '  1  0  0  0  0  0  0  0  0  0999 V2000',
  '    1.0000       BAD    0.0000 C',
  'M  END',
].join('\n');
const sdfBad = parseSDF(badCoordSDF);
assert('Malformed SDF coordinate (NaN y) rejected',
  sdfBad.atoms.length === 0,
  `atoms=${sdfBad.atoms.length}${sdfBad.atoms[0] ? ` (y=${sdfBad.atoms[0].y})` : ''}`);

assert('Empty/malformed SDF returns 0 atoms', parseSDF('empty').atoms.length === 0);

// PDB parser rejects plain text containing "ATOM" without coordinates
assert('PDB parser rejects fake text containing "ATOM" without coordinates', parsePDB('ATOM hello world').length === 0);

// Inspect buildDockingHTML for critical bugs:
const dockHtml = buildDockingHTML(multiChainPDB, validSDF, 0, 0, 0);
assert('Docking redrawLigand cleans up previous VDW surfaces (removeAllSurfaces)',
  dockHtml.includes('removeAllSurfaces'),
  dockHtml.includes('removeAllSurfaces') ? 'cleans up surfaces' : 'BUG: surface leak on repeated redraws');
assert('Docking drag mode supports desktop mouse events (mousedown/mousemove)',
  dockHtml.includes('mousedown') && dockHtml.includes('mousemove'),
  dockHtml.includes('mousedown') ? 'mouse + touch supported' : 'BUG: touch-only, broken on desktop web');
assert('Docking does NOT report fake kcal/mol binding affinity or Strong/Weak claim',
  !dockHtml.includes('kcal/mol') && !dockHtml.includes('Strong ✅'),
  dockHtml.includes('kcal/mol') ? 'BUG: displays mock heuristic as kcal/mol binding affinity' : 'honest proximity preview');

console.log('\n=== 3. FASTA PARSER ===');
const singleFasta = '>seq1 sample DNA\nATGCGCTA\nGGCC';
const f1 = parseFasta(singleFasta);
assert('Single valid multi-line FASTA record',
  f1.length === 1 && f1[0].id === 'seq1' && f1[0].description === 'sample DNA' && f1[0].sequence === 'ATGCGCTAGGCC' && f1[0].type === 'DNA' && Math.abs(f1[0].gc - (8 / 12) * 100) < 1e-6,
  `id=${f1[0]?.id} len=${f1[0]?.length} gc=${f1[0]?.gc.toFixed(1)}%`);

const multiFasta = '>dna1 all AT\nATATATAT\n>dna2 all GC\nGCGCGCGC\n>rna1 sample RNA\nAUGCUAGC\n>prot1 sample protein\nMKVLWAALLVTFLAGCQAKVEQAVETEPEPELRQQTEWQSGQRWELALGRFWDYLRWVQTLSEQVQEELLSSQVTQELRALMDETMKELKAYKSELEEQLTPVAEETRARLSKELQAAQARLGADMEDVCGRLVQYRGEVQAMLGQSTEELRVRLASHLRKLRKRLLRDADDLQKRLAVYQAGAREGAERGLSAIRERLGPLVEQGRVRAATVGSLAGQPLQERAQAWGERLRARMEEMGSRTRDRLDEVKEQVAEVRAKLEEQAQQIRLQAEAFQARLKSWFEPLVEDMQRQWAGLVEKVQAAVGTSAAPVPSDNH\n>empty_rec\n\n>dup_id first\nATGC\n>dup_id second\nGGCC';
const fm = parseFasta(multiFasta);
assert('Multiple records (DNA, RNA, Protein, skips empty record, preserves duplicate headers)',
  fm.length === 6 && fm[0].type === 'DNA' && fm[1].type === 'DNA' && fm[2].type === 'RNA' && fm[3].type === 'Protein' && fm[4].id === 'dup_id' && fm[5].id === 'dup_id',
  `count=${fm.length} types=${fm.map((s) => s.type).join(',')}`);

// Missing '>' header must NOT be parsed as a valid FASTA record
const noHeader = 'ATGCGCTA\nGGCCAATT';
const fNoHdr = parseFasta(noHeader);
assert('Missing ">" header returns 0 records (not misparsed)',
  fNoHdr.length === 0,
  `parsed=${fNoHdr.length}${fNoHdr[0] ? ` (misparsed id=${fNoHdr[0].id})` : ''}`);

// Unknown/invalid characters must be classified as Unknown (NOT DNA)
const unknownFasta = '>bad1\n12345$$$@@@';
const fUnk = parseFasta(unknownFasta);
assert('Unknown/invalid symbols classified as Unknown (not DNA)',
  fUnk.length === 1 && fUnk[0].type === 'Unknown',
  `type=${fUnk[0]?.type}`);

// FASTA stats: 0% GC DNA and 100% GC DNA must BOTH be included in avgGC and gcBuckets (80-100% inclusive, Protein excluded)
const statsTestSeqs = parseFasta('>at_only\nATATATAT\n>gc_only\nGCGCGCGC\n>prot\nMKVLWAALLV');
const st = computeFastaStats(statsTestSeqs);
assert('FASTA avgGC includes 0% GC DNA (avg of 0% and 100% = 50.0%)',
  st.avgGC === '50.0',
  `avgGC=${st.avgGC}%`);
assert('FASTA gcBuckets includes 100% GC in 80-100% bucket and excludes Protein from 0-20%',
  st.gcBuckets[0].count === 1 && st.gcBuckets[4].count === 1,
  `buckets=${st.gcBuckets.map((b) => `${b.label}:${b.count}`).join(', ')}`);

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
