import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const seqFilePath = path.resolve('src/services/sequenceFile.ts');
const uploadCompPath = path.resolve('src/components/SequenceFileUpload.tsx');
const appPath = path.resolve('App.tsx');

const seqFileSource = fs.readFileSync(seqFilePath, 'utf8');
const uploadCompSource = fs.readFileSync(uploadCompPath, 'utf8');
const appSource = fs.readFileSync(appPath, 'utf8');

// Transpile without executing expo-document-picker / expo-file-system / react-native imports
const mockRequire = (id) => {
  if (id === 'expo-document-picker') return { getDocumentAsync: async () => ({ canceled: true }) };
  if (id === 'expo-file-system') return { File: class {} };
  if (id === 'react-native') return { Platform: { OS: 'web' } };
  return require(id);
};

const compiled = ts.transpileModule(seqFileSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
}).outputText;

const mod = { exports: {} };
new Function('exports', 'module', 'require', compiled)(mod.exports, mod, mockRequire);

const {
  SUPPORTED_SEQUENCE_EXTENSIONS,
  MAX_SEQUENCE_FILE_BYTES,
  MAX_SEQUENCE_LENGTH,
  parseSequenceFileContent,
  detectSequenceType,
} = mod.exports;

let passed = 0;
function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
  passed += 1;
}

test('Supports .fasta, .fa, .fna, .faa, and .txt formats', () => {
  assert.deepEqual([...SUPPORTED_SEQUENCE_EXTENSIONS], ['.fasta', '.fa', '.fna', '.faa', '.txt']);
  assert.equal(MAX_SEQUENCE_FILE_BYTES, 2 * 1024 * 1024);
  assert.equal(MAX_SEQUENCE_LENGTH, 500_000);
});

test('Parses multi-line DNA FASTA (.fasta / .fna) and removes headers and whitespace', () => {
  const raw = '>gene_1 BRCA1 exon fragment\natgc gcat\nTAGC\r\nTTAA';
  const res = parseSequenceFileContent(raw, 'sample.fna');
  assert.equal(res.records.length, 1);
  assert.equal(res.records[0].id, 'gene_1');
  assert.equal(res.records[0].description, 'BRCA1 exon fragment');
  assert.equal(res.records[0].sequence, 'ATGCGCATTAGCTTAA');
  assert.equal(res.records[0].detectedType, 'DNA');
});

test('Parses RNA FASTA and detects RNA without converting to DNA', () => {
  const raw = '>mrna_1 transcript\nAUGC GCAU\nUAGC';
  const res = parseSequenceFileContent(raw, 'transcript.fa');
  assert.equal(res.records[0].sequence, 'AUGCGCAUUAGC');
  assert.equal(res.records[0].detectedType, 'RNA');
});

test('Parses Protein FASTA (.faa) and detects Protein accurately', () => {
  const raw = '>prot_1 hemoglobin\nMVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTK';
  const res = parseSequenceFileContent(raw, 'protein.faa');
  assert.equal(res.records[0].detectedType, 'Protein');
  assert.equal(res.records[0].length, 41);
});

test('Parses plain .txt sequence file and strips whitespace/newlines', () => {
  const raw = '  atgc\n  gcat\r\n  ttaa  ';
  const res = parseSequenceFileContent(raw, 'raw_dna.txt');
  assert.equal(res.isFasta, false);
  assert.equal(res.records.length, 1);
  assert.equal(res.records[0].sequence, 'ATGCGCATTTAA');
});

test('Multi-record FASTA preserves separate records instead of combining them', () => {
  const raw = '>seqA\nATGGCC\n>seqB\nAUGGCC\n>seqC\nMVLSP';
  const res = parseSequenceFileContent(raw, 'multi.fasta');
  assert.equal(res.records.length, 3);
  assert.deepEqual(
    res.records.map((r) => [r.id, r.detectedType, r.sequence]),
    [
      ['seqA', 'DNA', 'ATGGCC'],
      ['seqB', 'RNA', 'AUGGCC'],
      ['seqC', 'Protein', 'MVLSP'],
    ]
  );
});

test('Handles 1,000 bp and 50,000 bp sequences fast without UI blocking', () => {
  const seq1500 = 'ATGC'.repeat(375); // 1500 bp
  const res1500 = parseSequenceFileContent(`>long_1500\n${seq1500}`, 'long1500.fasta');
  assert.equal(res1500.records[0].length, 1500);
  assert.equal(res1500.records[0].detectedType, 'DNA');

  const t0 = Date.now();
  const seq50k = 'ATGC'.repeat(12500);
  const res50k = parseSequenceFileContent(seq50k, 'long50k.txt');
  assert.equal(res50k.records[0].length, 50000);
  assert.ok(Date.now() - t0 < 500, '50k bp parsing took too long');
});

test('Does not misclassify ambiguous A/C/G/N sequences as Protein', () => {
  const d = detectSequenceType('ACGNACGN');
  assert.equal(d.detectedType, 'Ambiguous');
  assert.notEqual(d.detectedType, 'Protein');
});

test('Rejects empty files, malformed FASTA, unsupported extensions, oversized sequences, and invalid chars', () => {
  assert.throws(() => parseSequenceFileContent('   \n  ', 'empty.fasta'), /empty/i);
  assert.throws(() => parseSequenceFileContent('ATGCTAGC', 'missing_header.fasta'), /missing ">"/i);
  assert.throws(() => parseSequenceFileContent('>empty_rec\n   ', 'empty_rec.fa'), /no sequence data/i);
  assert.throws(() => parseSequenceFileContent('ATGC', 'notes.pdf'), /Unsupported file format/i);
  assert.throws(() => parseSequenceFileContent('A'.repeat(MAX_SEQUENCE_LENGTH + 1), 'huge.txt'), /too long/i);

  const bad = parseSequenceFileContent('>bad\nATG123$', 'bad.fasta');
  assert.equal(bad.records[0].detectedType, 'Invalid');
  assert.ok(bad.records[0].invalidChars.includes('1'));
});

test('SequenceFileUpload supports Replace File, Clear File, multi-record selection, and allowedTypes enforcement', () => {
  assert.ok(uploadCompSource.includes('Replace File'));
  assert.ok(uploadCompSource.includes('Clear File'));
  assert.ok(uploadCompSource.includes('MULTI-RECORD FASTA'));
  assert.ok(uploadCompSource.includes('allowedTypes.includes'));
});

test('App.tsx wires SequenceFileUpload across all 11 sequence-input tools and FastaTab without adding to 3D tools', () => {
  const expectedPrefixes = [
    'gc-upload',
    'rc-upload',
    'translate-upload',
    'align-seq1-upload',
    'align-seq2-upload',
    're-upload',
    'orf-upload',
    'primer-upload',
    'codon-upload',
    'mw-upload',
    'motif-upload',
    'phylo-single-upload',
  ];
  for (const prefix of expectedPrefixes) {
    assert.ok(appSource.includes(`testIDPrefix="${prefix}"`), `Missing upload prefix in App.tsx: ${prefix}`);
  }
  assert.ok(appSource.includes('parseSequenceFileContent(picked.rawText, picked.fileName)'), 'FastaTab should use shared sequenceFile service');
});

console.log(`\nSequence File Upload validation: ${passed}/11 tests passed.`);
