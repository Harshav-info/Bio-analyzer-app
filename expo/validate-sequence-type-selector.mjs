import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const seqTypesPath = path.resolve('src/services/sequenceTypes.ts');
const selectorPath = path.resolve('src/components/SequenceTypeSelector.tsx');
const appPath = path.resolve('App.tsx');

const seqTypesSource = fs.readFileSync(seqTypesPath, 'utf8');
const selectorSource = fs.readFileSync(selectorPath, 'utf8');
const appSource = fs.readFileSync(appPath, 'utf8');

const compiled = ts.transpileModule(seqTypesSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
}).outputText;

const mod = { exports: {} };
new Function('exports', 'module', 'require', compiled)(mod.exports, mod, require);

const {
  SEQUENCE_TYPE_META,
  RNA_COMP,
  RNA_MW_TABLE,
  AA_MW_TABLE,
  validateSequenceByType,
  cleanSequenceByType,
  getSequenceValidationError,
  rnaCodonToDna,
} = mod.exports;

let passed = 0;
function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
  passed += 1;
}

test('DNA validation accepts ATGC+whitespace and rejects U or protein letters', () => {
  assert.equal(validateSequenceByType('atgc \nTAGC', 'DNA'), true);
  assert.equal(cleanSequenceByType('atgc \nTAGC', 'DNA'), 'ATGCTAGC');
  assert.equal(validateSequenceByType('AUGC', 'DNA'), false);
  assert.match(getSequenceValidationError('AUGC', 'DNA'), /Only A, T, G, C/i);
  assert.equal(validateSequenceByType('MVLSP', 'DNA'), false);
});

test('RNA validation accepts AUGC+whitespace and rejects T or protein letters', () => {
  assert.equal(validateSequenceByType('augc \nUAGC', 'RNA'), true);
  assert.equal(cleanSequenceByType('augc \nUAGC', 'RNA'), 'AUGCUAGC');
  assert.equal(validateSequenceByType('ATGC', 'RNA'), false);
  assert.match(getSequenceValidationError('ATGC', 'RNA'), /Only A, U, G, C/i);
  assert.equal(RNA_COMP.A, 'U');
  assert.equal(RNA_COMP.U, 'A');
  assert.equal(rnaCodonToDna('AUG'), 'ATG');
});

test('Protein validation accepts 20 standard amino acids and rejects digits/invalid symbols', () => {
  assert.equal(validateSequenceByType('mvlspadktnvk', 'Protein'), true);
  assert.equal(cleanSequenceByType('mvlsp adk\ntnvk', 'Protein'), 'MVLSPADKTNVK');
  assert.equal(validateSequenceByType('MVL123*', 'Protein'), false);
  assert.match(getSequenceValidationError('MVL123*', 'Protein'), /standard 1-letter amino acid/i);
});

test('Aligned sequence validation allows gaps (-) when allowGaps=true', () => {
  assert.equal(validateSequenceByType('ATG-C', 'DNA', true), true);
  assert.equal(validateSequenceByType('AUG-C', 'RNA', true), true);
  assert.equal(validateSequenceByType('MVL-K', 'Protein', true), true);
  assert.equal(validateSequenceByType('ATG-U', 'DNA', true), false);
  assert.equal(validateSequenceByType('AUG-T', 'RNA', true), false);
  assert.match(getSequenceValidationError('AUG-T', 'RNA', true), /gap characters/i);
});

test('Empty input and long sequences (20,000+ residues) behave cleanly', () => {
  assert.equal(getSequenceValidationError('', 'DNA'), '');
  assert.equal(getSequenceValidationError('   ', 'RNA'), '');
  const longDNA = 'ATGC'.repeat(5000);
  const longRNA = 'AUGC'.repeat(5000);
  const longProt = 'MVLSP'.repeat(4000);
  assert.equal(validateSequenceByType(longDNA, 'DNA'), true);
  assert.equal(cleanSequenceByType(longDNA, 'DNA').length, 20000);
  assert.equal(validateSequenceByType(longRNA, 'RNA'), true);
  assert.equal(validateSequenceByType(longProt, 'Protein'), true);
});

test('Type-specific placeholders, labels, and MW tables are defined', () => {
  assert.match(SEQUENCE_TYPE_META.DNA.placeholder, /ATGC/);
  assert.match(SEQUENCE_TYPE_META.RNA.placeholder, /AUGC/);
  assert.match(SEQUENCE_TYPE_META.Protein.placeholder, /MVL/);
  assert.ok(RNA_MW_TABLE.U > 300);
  assert.ok(AA_MW_TABLE.W > 180);
});

test('SequenceTypeSelector exposes accessible pill options matching BioAnalyzer theme', () => {
  assert.ok(selectorSource.includes('SEQUENCE TYPE'));
  assert.ok(selectorSource.includes('accessibilityRole="button"'));
  assert.ok(selectorSource.includes('accessibilityState={{ selected: active }}'));
  assert.ok(selectorSource.includes('${testIDPrefix}-${opt.toLowerCase()}'));
});

test('App.tsx wires sequence-type selectors for all 11 sequence tools with scientifically valid options', () => {
  const expectedSelectors = [
    ['gc-seqtype', "options={['DNA', 'RNA']}"],
    ['rc-seqtype', "options={['DNA', 'RNA']}"],
    ['translate-seqtype', "options={['DNA', 'RNA']}"],
    ['align-seqtype', "options={['DNA', 'RNA', 'Protein']}"],
    ['re-seqtype', "options={['DNA']}"],
    ['orf-seqtype', "options={['DNA']}"],
    ['primer-seqtype', "options={['DNA']}"],
    ['codon-seqtype', "options={['DNA', 'RNA']}"],
    ['mw-seqtype', "options={['DNA', 'RNA', 'Protein']}"],
    ['motif-seqtype', "options={['DNA']}"],
    ['phylo-seqtype', "options={['DNA', 'RNA', 'Protein']}"],
  ];
  for (const [prefix, opts] of expectedSelectors) {
    assert.ok(appSource.includes(`testIDPrefix="${prefix}"`), `Missing selector prefix: ${prefix}`);
    const idx = appSource.indexOf(`testIDPrefix="${prefix}"`);
    const snippet = appSource.slice(Math.max(0, idx - 160), idx + 80);
    assert.ok(snippet.includes(opts), `Expected ${opts} near ${prefix}`);
  }
});

test('Switching sequence type clears stale results and re-validates existing input', () => {
  for (const fnName of ['GCTab', 'RCTab', 'TranslateTab', 'AlignTab', 'CodonTab', 'MWTab', 'PhyloTab']) {
    const start = appSource.indexOf(`function ${fnName}(`);
    assert.ok(start !== -1, `Missing ${fnName}`);
    const slice = appSource.slice(start, start + 1400);
    assert.ok(slice.includes('onSelectType'), `Missing onSelectType in ${fnName}`);
    assert.ok(slice.includes('getSequenceValidationError'), `Missing re-validation in ${fnName}`);
  }
});

console.log(`\nSequence Type Selector validation: ${passed}/9 tests passed.`);
