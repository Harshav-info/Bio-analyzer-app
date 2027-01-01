import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const insightsTsPath = path.resolve('src/services/scientificInsights.ts');
const panelTsxPath = path.resolve('src/components/ScientificInsightsPanel.tsx');
const appTsxPath = path.resolve('App.tsx');

const insightsSource = fs.readFileSync(insightsTsPath, 'utf8');
const panelSource = fs.readFileSync(panelTsxPath, 'utf8');
const appSource = fs.readFileSync(appTsxPath, 'utf8');

const compiled = ts.transpileModule(insightsSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
}).outputText;

const mod = { exports: {} };
const fn = new Function('exports', 'module', 'require', compiled);
fn(mod.exports, mod, require);

const {
  buildGCInsights,
  buildPrimerInsights,
  buildORFInsights,
  buildRestrictionInsights,
  buildRCInsights,
  buildTranslationInsights,
  buildCodonInsights,
  buildMotifInsights,
  buildAlignInsights,
  buildMWInsights,
} = mod.exports;

let passed = 0;
function test(name, checkFn) {
  checkFn();
  console.log(`PASS: ${name}`);
  passed += 1;
}

function assertValidInsightShape(insight, expectedTitle, expectResults) {
  assert.equal(insight.toolTitle, expectedTitle);
  assert.equal(insight.hasResults, expectResults);
  assert.ok(typeof insight.concept === 'string' && insight.concept.length > 40);
  assert.ok(Array.isArray(insight.interpretation) && insight.interpretation.length >= 1);
  assert.ok(insight.interpretation.every((line) => typeof line === 'string' && line.length > 15));
  assert.ok(typeof insight.whyItMatters === 'string' && insight.whyItMatters.length > 30);
  assert.ok(typeof insight.considerations === 'string' && insight.considerations.length > 30);
}

// 1. GC Content Analyzer
test('buildGCInsights handles null and populated results accurately', () => {
  const empty = buildGCInsights(null);
  assertValidInsightShape(empty, 'GC Content Analyzer', false);

  const highGC = buildGCInsights({ gc: 70, at: 30, len: 20, A: 3, T: 3, G: 7, C: 7 });
  assertValidInsightShape(highGC, 'GC Content Analyzer', true);
  assert.match(highGC.interpretation.join(' '), /70\.00% GC/);
  assert.match(highGC.interpretation.join(' '), /20 bp/);
  assert.match(highGC.considerations, /not inherently better or worse|universally "ideal"/i);

  const lowGC = buildGCInsights({ gc: 25, at: 75, len: 12, A: 5, T: 4, G: 2, C: 1 });
  assertValidInsightShape(lowGC, 'GC Content Analyzer', true);
  assert.match(lowGC.interpretation.join(' '), /Wallace rule/);
});

// 2. Primer Designer
test('buildPrimerInsights handles null, no-pair, and bestPair states', () => {
  const empty = buildPrimerInsights(null);
  assertValidInsightShape(empty, 'Primer Designer', false);

  const noPair = buildPrimerInsights({ bestPair: null, evaluatedFwd: 14, evaluatedRev: 12 });
  assertValidInsightShape(noPair, 'Primer Designer', false);
  assert.match(noPair.interpretation.join(' '), /≥40 bp/);

  const withPair = buildPrimerInsights({
    bestPair: {
      ampliconLen: 245,
      deltaTm: 1.2,
      potentialHeterodimer: false,
      pairScore: 8,
      warnings: [],
      fwd: { length: 20, gc: 50, tm: 59.8, gcClamp: 'Good', selfComplementary: false, potentialHairpin: false, score: 92 },
      rev: { length: 21, gc: 52.4, tm: 61.0, gcClamp: 'Good', selfComplementary: false, potentialHairpin: false, score: 90 },
    },
    evaluatedFwd: 24,
    evaluatedRev: 22,
  });
  assertValidInsightShape(withPair, 'Primer Designer', true);
  assert.match(withPair.interpretation.join(' '), /245 bp/);
  assert.match(withPair.interpretation.join(' '), /1\.2 °C/);
  assert.match(withPair.considerations, /not guaranteed experimental optimality/i);
});

// 3. ORF Finder
test('buildORFInsights handles null, empty ORFs, and 6-frame candidates without overclaiming genes', () => {
  assertValidInsightShape(buildORFInsights(null), 'ORF Finder', false);

  const none = buildORFInsights([]);
  assertValidInsightShape(none, 'ORF Finder', true);
  assert.match(none.interpretation.join(' '), /0 complete canonical ATG/i);

  const found = buildORFInsights([
    { frame: '+1', strand: '+', start: 1, end: 300, len: 300, aaLen: 99 },
    { frame: '-2', strand: '-', start: 10, end: 129, len: 120, aaLen: 39 },
  ]);
  assertValidInsightShape(found, 'ORF Finder', true);
  assert.match(found.interpretation.join(' '), /Detected 2 complete ORFs/);
  assert.match(found.interpretation.join(' '), /300 bp \(99 amino acids\)/);
  assert.match(found.considerations, /Not every ORF is a confirmed biological gene/i);
});

// 4. Restriction Cut-Site Finder
test('buildRestrictionInsights computes linear fragment count and sizes accurately', () => {
  assertValidInsightShape(buildRestrictionInsights(null, 0), 'Restriction Cut-Site Finder', false);

  const zeroHits = buildRestrictionInsights([], 120);
  assertValidInsightShape(zeroHits, 'Restriction Cut-Site Finder', true);
  assert.match(zeroHits.interpretation.join(' '), /0 recognition sites/);

  const twoHits = buildRestrictionInsights(
    [
      { name: 'EcoRI', site: 'GAATTC', positions: [20], cutPositions: [20] },
      { name: 'BamHI', site: 'GGATCC', positions: [80], cutPositions: [80] },
    ],
    150
  );
  assertValidInsightShape(twoHits, 'Restriction Cut-Site Finder', true);
  assert.match(twoHits.interpretation.join(' '), /EcoRI/);
  assert.match(twoHits.interpretation.join(' '), /BamHI/);
  assert.match(twoHits.interpretation.join(' '), /Combined linear digest across 150 bp yields 3 fragments/);
  assert.match(twoHits.interpretation.join(' '), /20 bp, 60 bp, 70 bp/);
});

// 5. Reverse Complement
test('buildRCInsights handles palindrome vs non-palindrome strands', () => {
  assertValidInsightShape(buildRCInsights(null), 'Reverse Complement', false);

  const pal = buildRCInsights({ orig: 'GAATTC', rev: 'CTTAAG', comp: 'CTTAAG', rc: 'GAATTC' });
  assertValidInsightShape(pal, 'Reverse Complement', true);
  assert.match(pal.interpretation.join(' '), /palindrome detected/i);

  const nonPal = buildRCInsights({ orig: 'ATGGCC', rev: 'CCGGTA', comp: 'TACCGG', rc: 'GGCCAT' });
  assertValidInsightShape(nonPal, 'Reverse Complement', true);
  assert.match(nonPal.interpretation.join(' '), /antiparallel partner strand/i);
});

// 6. Protein Translation
test('buildTranslationInsights reports amino acids, stop codon, and remainder bases', () => {
  assertValidInsightShape(buildTranslationInsights(null), 'Protein Translation', false);

  const res = buildTranslationInsights({
    codons: [
      { codon: 'ATG', aa: 'Met' },
      { codon: 'GCT', aa: 'Ala' },
      { codon: 'TAA', aa: 'Stop' },
    ],
    aaCount: 2,
    remainder: 0,
  });
  assertValidInsightShape(res, 'Protein Translation', true);
  assert.match(res.interpretation.join(' '), /2 amino acids/);
  assert.match(res.interpretation.join(' '), /in-frame Stop codon/);
});

// 7. Codon Usage
test('buildCodonInsights summarizes dominant codon and sequence-only scope', () => {
  assertValidInsightShape(buildCodonInsights(null), 'Codon Usage', false);

  const res = buildCodonInsights({
    table: [
      { codon: 'GCT', aa: 'Ala', count: 4, pct: '50.0' },
      { codon: 'ATG', aa: 'Met', count: 4, pct: '50.0' },
    ],
    total: 8,
    remainder: 1,
  });
  assertValidInsightShape(res, 'Codon Usage', true);
  assert.match(res.interpretation.join(' '), /8 complete Frame \+1 codons/);
  assert.match(res.interpretation.join(' '), /GCT \(Ala\)/);
  assert.match(res.considerations, /submitted sequence/i);
});

// 8. Motif Finder
test('buildMotifInsights distinguishes +/- strand hits and zero-hit results', () => {
  assertValidInsightShape(buildMotifInsights(null), 'Motif Finder', false);

  const res = buildMotifInsights([
    { name: 'TATA Box', pattern: 'TATAAA', hits: [{ position: 12 }], rc_hits: [{ position: 44 }] },
  ]);
  assertValidInsightShape(res, 'Motif Finder', true);
  assert.match(res.interpretation.join(' '), /Detected 1 forward \(\+\) and 1 reverse-complement/);
  assert.match(res.interpretation.join(' '), /TATA Box \(\+:1, −:1\)/);
});

// 9. Sequence Alignment
test('buildAlignInsights summarizes identity, matches, gaps, and Needleman-Wunsch scope', () => {
  assertValidInsightShape(buildAlignInsights(null), 'Sequence Alignment', false);

  const res = buildAlignInsights({
    a1: 'ATGC-T',
    a2: 'ATGGAT',
    mid: '||| .|',
    score: 1,
    identity: '66.7',
    matches: 4,
  });
  assertValidInsightShape(res, 'Sequence Alignment', true);
  assert.match(res.interpretation.join(' '), /66\.7% identity/);
  assert.match(res.interpretation.join(' '), /1 total gap position/);
});

// 10. Molecular Weight
test('buildMWInsights calculates kDa and purine/pyrimidine breakdown', () => {
  assertValidInsightShape(buildMWInsights(null), 'Molecular Weight', false);

  const res = buildMWInsights({
    A: 5,
    T: 5,
    G: 5,
    C: 5,
    len: 20,
    ssMW: '6150.0',
    dsMW: '12300.0',
    ssMWNum: 6150,
    dsMWNum: 12300,
  });
  assertValidInsightShape(res, 'Molecular Weight', true);
  assert.match(res.interpretation.join(' '), /6\.15 kDa/);
  assert.match(res.interpretation.join(' '), /12\.30 kDa/);
  assert.match(res.interpretation.join(' '), /10 purines.*10 pyrimidines/);
});

// 11. ScientificInsightsPanel component structure & responsive layout
test('ScientificInsightsPanel implements required sections and responsive desktop/mobile behavior', () => {
  for (const heading of [
    'Understand the Concept',
    'Interpret Your Results',
    'Why It Matters',
    'Important Considerations',
  ]) {
    assert.ok(panelSource.includes(heading), `Missing section heading: ${heading}`);
  }
  assert.ok(panelSource.includes('width >= 960'), 'Expected 960px responsive breakpoint');
  assert.ok(panelSource.includes('width: 340'), 'Expected 340px desktop panel width');
  assert.ok(panelSource.includes('LIVE INTERPRETATION'));
  assert.ok(panelSource.includes('CONCEPT GUIDE'));
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(panelSource), 'No decorative emojis in ScientificInsightsPanel');
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(insightsSource), 'No decorative emojis in scientificInsights.ts');
});

// 12. App.tsx wiring across all 10 simple tools & preservation of existing testIDs
test('App.tsx wraps all 10 simple tools with ToolWithInsights and preserves core testIDs', () => {
  const expectedPanelTestIDs = [
    'gc-insights-panel',
    'rc-insights-panel',
    'translate-insights-panel',
    'align-insights-panel',
    're-insights-panel',
    'orf-insights-panel',
    'primer-insights-panel',
    'codon-insights-panel',
    'mw-insights-panel',
    'motif-insights-panel',
  ];
  for (const id of expectedPanelTestIDs) {
    assert.ok(appSource.includes(`testID="${id}"`), `Missing panel testID in App.tsx: ${id}`);
  }

  const preservedToolTestIDs = [
    'gc-sequence-input',
    'gc-analyze-button',
    'gc-result',
    'rc-sequence-input',
    'rc-compute-button',
    'rc-result',
    'translate-sequence-input',
    'translate-run-button',
    'translate-result',
    'align-seq1-input',
    'align-run-button',
    'align-result',
    're-sequence-input',
    're-find-button',
    're-result',
    'orf-sequence-input',
    'orf-find-button',
    'orf-result',
    'primer-sequence-input',
    'primer-design-button',
    'primer-result',
    'codon-sequence-input',
    'codon-analyze-button',
    'codon-result',
    'mw-sequence-input',
    'mw-calculate-button',
    'mw-result',
    'motif-sequence-input',
    'motif-search-button',
    'motif-result',
  ];
  for (const id of preservedToolTestIDs) {
    assert.ok(appSource.includes(`testID="${id}"`), `Missing preserved testID in App.tsx: ${id}`);
  }
  assert.ok(!appSource.includes("backgroundColor: '#030f1a'"), 'Dark row color in CodonTab should use C.surface2');
});

console.log(`\nScientific Insights validation: ${passed}/12 tests passed.`);
