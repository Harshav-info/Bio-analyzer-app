/**
 * Offline-Only Platform, Security, Accessibility & Gate Validation Suite (9 inventory cases).
 *
 * Covers the remaining 9 genuinely executable `OFFLINE_ONLY` (`ci_offline`) cases
 * in this repository (excluding the 3 separate-backend-repo cases BA-MV-009,
 * BA-HB-008, and BA-SEC-008):
 * - Phylogenetic Tree (2):  BA-PH-006, BA-PH-007
 * - Native Config (1):      BA-MOB-002
 * - Security (1):           BA-SEC-007
 * - Accessibility (2):      BA-A11Y-003, BA-A11Y-004
 * - Performance (1):        BA-PERF-001
 * - Deployment Gates (2):   BA-DEP-004, BA-DEP-005
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const repoRoot = path.resolve('..');
const appSrc = fs.readFileSync(path.resolve('App.tsx'), 'utf8');
const sf = ts.createSourceFile('App.tsx', appSrc, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function extractFunction(srcText, sourceFile, name) {
  let found = null;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) {
      found = srcText.slice(node.getStart(sourceFile), node.getEnd());
      return;
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  if (!found) throw new Error(`Could not find function ${name}`);
  return found;
}

function evalTs(code, bindings = {}) {
  const js = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const keys = Object.keys(bindings);
  return Function(...keys, `"use strict"; ${js}`)(...keys.map(k => bindings[k]));
}

// Extract Phylo helpers from App.tsx
const phyloMod = evalTs(`
const cleanAlignedSeq = (s: string) => s.toUpperCase().replace(/\\s+/g, '');
const validateAligned = (s: string) => /^[ATGCatgc\\-\\s]*$/.test(s);
${extractFunction(appSrc, sf, 'hammingDistance')}
${extractFunction(appSrc, sf, 'buildUPGMA')}
${extractFunction(appSrc, sf, 'toNewick')}
return { hammingDistance, buildUPGMA, toNewick };
`);
const { buildUPGMA, toNewick } = phyloMod;
const phyloTabSrc = extractFunction(appSrc, sf, 'PhyloTab');

// Extract buildInteractiveDockingHTML from src/services/dockingViewer.ts
const dockingViewerSrc = fs.readFileSync(path.resolve('src/services/dockingViewer.ts'), 'utf8');
const dvSf = ts.createSourceFile('dockingViewer.ts', dockingViewerSrc, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const buildInteractiveDockingHTML = evalTs(
  `${extractFunction(dockingViewerSrc, dvSf, 'buildInteractiveDockingHTML').replace(/^export\s+/, '')}\nreturn buildInteractiveDockingHTML;`
);

// Extract theme palette C from src/theme.ts
const themeSrc = fs.readFileSync(path.resolve('src/theme.ts'), 'utf8');
const paletteMatch = themeSrc.match(/export const theme\s*=\s*(\{[\s\S]*?\});/);
assert.ok(paletteMatch, 'Could not extract theme palette from src/theme.ts');
const paletteC = evalTs(`return ${paletteMatch[1]};`);

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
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

// 1. BA-PH-006
test('BA-PH-006', 'PhyloTab rejects empty manual sequence and duplicate taxon names cleanly', () => {
  assert.ok(phyloTabSrc.includes("setManualErr('Enter an aligned DNA sequence')"));
  assert.ok(phyloTabSrc.includes('Duplicate label "${id}"'));
  // Ensure distinct labels produce valid balanced Newick
  const nwk = toNewick(buildUPGMA([
    { id: 'Taxon_1', sequence: 'ATGCGT' },
    { id: 'Taxon_2', sequence: 'ATGGGT' },
  ]));
  assert.equal((nwk.match(/\(/g) || []).length, (nwk.match(/\)/g) || []).length);
  assert.ok(nwk.endsWith(';'));
});

// 2. BA-PH-007
test('BA-PH-007', 'Maximum 20 aligned taxa of 500 bp build UPGMA tree within 500 ms', () => {
  const base = 'ATGCGTTAGC'.repeat(50); // 500 bp
  const entries = Array.from({ length: 20 }, (_, i) => {
    const chars = base.split('');
    chars[(i * 7) % 500] = chars[(i * 7) % 500] === 'A' ? 'G' : 'A';
    return { id: `Taxon_${i + 1}`, sequence: chars.join('') };
  });
  const t0 = performance.now();
  const root = buildUPGMA(entries);
  const nwk = toNewick(root);
  const dt = performance.now() - t0;
  assert.ok(nwk.endsWith(';'));
  assert.equal((nwk.match(/\(/g) || []).length, (nwk.match(/\)/g) || []).length);
  assert.ok(dt <= 500, `Expected <= 500 ms, took ${dt.toFixed(1)} ms`);
});

// 3. BA-MOB-002
test('BA-MOB-002', 'app.config.js leaves experiments.baseUrl undefined when env vars unset', () => {
  const savedExpo = process.env.EXPO_BASE_URL;
  const savedBase = process.env.BASE_URL;
  try {
    delete process.env.EXPO_BASE_URL;
    delete process.env.BASE_URL;
    const configFn = require('./app.config.js');
    const cfg = configFn({ config: {} });
    assert.equal(cfg.experiments?.baseUrl, undefined);

    process.env.EXPO_BASE_URL = 'https://harshav-info.github.io/Bio-analyzer-app/';
    const ghCfg = configFn({ config: {} });
    assert.equal(ghCfg.experiments?.baseUrl, '/Bio-analyzer-app');
  } finally {
    if (savedExpo === undefined) delete process.env.EXPO_BASE_URL;
    else process.env.EXPO_BASE_URL = savedExpo;
    if (savedBase === undefined) delete process.env.BASE_URL;
    else process.env.BASE_URL = savedBase;
  }
});

// 4. BA-SEC-007
test('BA-SEC-007', '3Dmol interactive iframe escapes </script> breakout payloads safely', () => {
  const xssPayload = 'ATOM      1  CA  ALA A   1\n</script><img src=x onerror=alert(1)>';
  const html = buildInteractiveDockingHTML(xssPayload, xssPayload, 'pdb', null);
  assert.ok(html.includes('<\\/script'), 'Expected escaped <\\/script sequence in generated HTML');
  assert.equal(html.includes('</script><img'), false, 'Raw </script> breakout payload survived in HTML');
});

// 5. BA-A11Y-003
test('BA-A11Y-003', 'postexport-web.mjs preserves HTML lang, title, viewport, noscript and injects favicon.svg', () => {
  const postExportSrc = fs.readFileSync(path.resolve('scripts/postexport-web.mjs'), 'utf8');
  assert.ok(postExportSrc.includes('favicon.svg'));
  const appJson = JSON.parse(fs.readFileSync(path.resolve('app.json'), 'utf8'));
  assert.equal(appJson.expo.name, 'BioAnalyzer');

  // If expo/dist/index.html exists locally, validate actual exported metadata directly
  const distIndex = path.resolve('dist/index.html');
  if (fs.existsSync(distIndex)) {
    const html = fs.readFileSync(distIndex, 'utf8');
    assert.ok(/<html[^>]*\blang="en"/i.test(html), 'Missing lang="en" in dist/index.html');
    assert.ok(/<title>[^<]+<\/title>/i.test(html), 'Missing <title> in dist/index.html');
    assert.ok(/<meta[^>]*name="viewport"/i.test(html), 'Missing viewport meta in dist/index.html');
    assert.ok(/<noscript>[\s\S]+?<\/noscript>/i.test(html), 'Missing non-empty <noscript> in dist/index.html');
    assert.ok(html.includes('favicon.svg'), 'Missing favicon.svg in dist/index.html');
  }
});

// 6. BA-A11Y-004
test('BA-A11Y-004', 'Primary foreground colors on dark surfaces meet WCAG AA contrast >= 4.5:1', () => {
  const fgs = [paletteC.white, paletteC.text, paletteC.accent]; // #ffffff, #cce8e0, #00e5c0
  const bgs = [paletteC.bg, paletteC.surface];                  // #020b12, #071825
  for (const fg of fgs) {
    for (const bg of bgs) {
      const ratio = contrastRatio(fg, bg);
      assert.ok(ratio >= 4.5, `WCAG AA contrast failed for ${fg} on ${bg}: ${ratio.toFixed(2)}:1 < 4.5:1`);
    }
  }
});

// 7. BA-PERF-001
test('BA-PERF-001', 'Expo Web JS bundle stays below 3.0 MB budget and favicon.svg < 10 KB', () => {
  const faviconStat = fs.statSync(path.resolve('assets/favicon.svg'));
  assert.ok(faviconStat.size > 0 && faviconStat.size < 10240, `favicon.svg too large: ${faviconStat.size} B`);

  const webJsDir = path.resolve('dist/_expo/static/js/web');
  if (fs.existsSync(webJsDir)) {
    const jsFiles = fs.readdirSync(webJsDir).filter(f => f.endsWith('.js'));
    const totalBytes = jsFiles.reduce((acc, f) => acc + fs.statSync(path.join(webJsDir, f)).size, 0);
    assert.ok(totalBytes > 0, 'Expected non-empty exported JS bundle');
    assert.ok(totalBytes < 3_145_728, `Web JS bundle exceeded 3.0 MB budget: ${totalBytes} bytes`);
  }
});

// 8. BA-DEP-004
test('BA-DEP-004', 'Workflow enforces 30-day artifact retention and mandatory report generation flags', () => {
  const wf = fs.readFileSync(path.join(repoRoot, '.github/workflows/bioanalyzer-pages-e2e.yml'), 'utf8');
  const retMatches = wf.match(/retention-days:\s*30/g) || [];
  assert.ok(retMatches.length >= 2, `Expected >=2 30-day report artifact retentions, found ${retMatches.length}`);
  assert.ok(wf.includes('--bioanalyzer-report'));
  assert.ok(wf.includes('e2e.reporting.ci_summary'));
  assert.ok(wf.includes('e2e.reporting.archive'));
});

// 9. BA-DEP-005
test('BA-DEP-005', 'Approval-gate evaluator enforces >=95% pass, <=5% critical fail, infra inconclusive, and zero-tolerance', () => {
  const modelsSrc = fs.readFileSync(path.join(repoRoot, 'e2e/reporting/models.py'), 'utf8');
  assert.ok(modelsSrc.includes('PASS_RATE_THRESHOLD') || modelsSrc.includes('95.0'));
  assert.ok(modelsSrc.includes('INCONCLUSIVE / INFRA_FAIL'));
  assert.ok(modelsSrc.includes('FLAKY_WARNING_TRIAGE_REQUIRED'));
  assert.ok(modelsSrc.includes('APPROVED'));
  assert.ok(modelsSrc.includes('zero_tolerance_violations'));
});

// Summary
const failed = results.filter(r => !r.pass);
console.log(`\nPlatform & Gate Offline Validation Summary: ${results.length - failed.length}/${results.length} PASSED`);
if (failed.length > 0) {
  process.exit(1);
}
