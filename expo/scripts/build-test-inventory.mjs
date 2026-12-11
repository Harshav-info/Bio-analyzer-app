import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { TOOL_CASES } from './inventory/tools-cases.mjs';
import { PLATFORM_CASES } from './inventory/platform-cases.mjs';

const REQUIRED_FIELDS = [
  'test_id',
  'category',
  'tool_or_feature',
  'description',
  'preconditions',
  'steps',
  'expected_result',
  'assertion_method',
  'failure_condition',
  'severity',
  'execution_layer',
  'execution_target',
  'safe_for_production',
  'requires_qa_account_or_data',
  'test_status',
  'implemented_in',
  'requires_scientific_review',
];

const VALID_SEVERITIES = new Set(['Critical', 'High', 'Medium', 'Low']);
const VALID_TARGETS = new Set(['ci_offline', 'live_prod_readonly', 'staging_qa_write', 'manual_device']);
const VALID_STATUSES = new Set([
  'Implemented and executed',
  'Implemented but environment-gated',
  'Implemented but not yet executed',
  'Planned',
  'Manual and not yet performed',
]);

const REQUIRED_TOOLS = [
  'GC Content', 'Reverse Complement', 'Protein Translation', 'Sequence Alignment',
  'Restriction Enzymes', 'ORF Finder', 'Primer Designer', 'Codon Usage',
  'Molecular Weight', 'FASTA Parser', '3D PDB Viewer', 'Mutant Viewer',
  'Ligand Docking', 'Motif Finder', 'Phylogenetic Tree',
];

// Loophole A: Reject generic subjective phrasing AND require an objective measurable/observable oracle
const FORBIDDEN_VAGUE_PHRASES_RE =
  /\b(works properly|works correctly|handles correctly|handles errors|displays properly|should be responsive|produces valid results|valid output|works cleanly|loads cleanly|renders cleanly|updates cleanly)\b/i;

const OBJECTIVE_ORACLE_RE =
  /(\d|HTTP \d{3}|===|!==|==|!=|<=|>=|<|>|%|°C|Å|\bDa\b|\bbp\b|\baa\b|\bms\b|\bMB\b|\bKB\b|"[^"]+"|'[^']+'|\btrue\b|\bfalse\b|\bnull\b|\bexit code\b|\baria-|\brole=|\blang=|<title>|\bSHA-256\b|\bRFC-4180\b|\bNewick\b|\bATOM\b|\bROOT\b|\bPDBQT\b|\blocalStorage\b|\bwindow\.|\bAlert\.alert\b|\bShare sheet\b|\bAuthScreen\b|\bAI_UNAVAILABLE_MSG\b|\bINCONCLUSIVE\b|\bFAIL\b|\bPASS\b|\bdenied\b|\brejected\b|\bremoved\b|\bdisabled\b|\bomitted\b|\bpreserved\b|\bmatches\b|\bequals\b|\bunchanged\b)/;

const LEGACY_BROKEN_SUITE_RE = /validate-batch[345]\.mjs/i;

/**
 * Documented scientific-review evidence format required whenever `scientific_review_approved: true`:
 *   "Reviewer: <name> | Date: YYYY-MM-DD | Ref: <evidence reference>"
 */
const SCIENTIFIC_REVIEW_EVIDENCE_RE =
  /Reviewer\s*:\s*[^|]+?\|\s*Date\s*:\s*\d{4}-\d{2}-\d{2}\s*\|\s*Ref\s*:\s*\S+/i;

/**
 * Resolves backend `api/` files portably:
 * 1. If `BACKEND_DIR` (or `backendDir` override) is configured, reads `<BACKEND_DIR>/api` directly.
 *    Fails clearly if the configured directory or its `api/` subdirectory does not exist.
 * 2. Otherwise falls back to WSL Ubuntu lookup (`$HOME/BioAnalyzer-Backend/api`).
 * 3. If neither is available, returns `{ ok: false, error }` so callers fail clearly rather than silently passing.
 */
export function resolveBackendApiFiles({
  backendDir = process.env.BACKEND_DIR,
  allowWslFallback = true,
} = {}) {
  const configured = typeof backendDir === 'string' ? backendDir.trim() : '';
  if (configured) {
    const apiDir = path.resolve(configured, 'api');
    if (!fs.existsSync(apiDir) || !fs.statSync(apiDir).isDirectory()) {
      return {
        ok: false,
        files: null,
        source: 'BACKEND_DIR',
        error: `Configured BACKEND_DIR does not contain a valid api/ directory ("${apiDir}").`,
      };
    }
    const entries = fs
      .readdirSync(apiDir)
      .map((name) => `api/${name}`);
    return { ok: true, files: new Set(entries), source: 'BACKEND_DIR', error: null };
  }

  if (allowWslFallback) {
    try {
      const out = execFileSync(
        'wsl',
        ['-d', 'Ubuntu', '--', 'bash', '-c', 'ls -1 "$HOME/BioAnalyzer-Backend/api" 2>/dev/null'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      );
      const entries = out
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((name) => `api/${name}`);
      if (entries.length > 0) {
        return { ok: true, files: new Set(entries), source: 'WSL', error: null };
      }
    } catch {
      // Fall through to explicit unavailable error below
    }
  }

  return {
    ok: false,
    files: null,
    source: 'none',
    error: 'Backend API directory is unavailable (BACKEND_DIR is unset and WSL fallback failed). Set BACKEND_DIR to validate api/ references.',
  };
}

// Parse explicit case numbers from assertion label, e.g. "Cases 1-6, 9-12" or "Case 8 (...)"
function extractCaseNumbers(assertionLabel) {
  const nums = new Set();
  const match = assertionLabel.match(/\bCases?\s+([0-9,\s–&-]+)/i);
  if (!match) return nums;
  const spec = match[1].replace(/&/g, ',').replace(/–/g, '-');
  for (const part of spec.split(',')) {
    const t = part.trim();
    const range = t.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) nums.add(i);
    } else if (/^\d+$/.test(t)) {
      nums.add(Number(t));
    }
  }
  return nums;
}

export function validateInventory(
  cases,
  { rootDir = process.cwd(), backendLookup = null, checkRequiredTools = true } = {}
) {
  const seenIds = new Set();
  const seenSignatures = new Set();
  const seenExactImpl = new Map(); // normalized "file :: assertion" -> test_id
  const seenFileCaseNums = new Map(); // file -> Map(caseNum -> test_id)
  const errors = [];
  let reportedBackendUnavailable = false;

  for (const [idx, c] of cases.entries()) {
    const label = `Row ${idx} (${c.test_id || 'NO_ID'})`;

    // 1. Mandatory fields
    for (const f of REQUIRED_FIELDS) {
      if (f === 'implemented_in') continue;
      const val = c[f];
      if (val === undefined || val === null || (typeof val === 'string' && !val.trim())) {
        errors.push(`${label}: missing mandatory field "${f}"`);
      }
    }

    // 2. Duplicate IDs and duplicate signatures
    if (seenIds.has(c.test_id)) {
      errors.push(`${label}: duplicate test_id "${c.test_id}"`);
    }
    seenIds.add(c.test_id);

    const sig = `${c.tool_or_feature}::${c.description}`.toLowerCase().trim();
    if (seenSignatures.has(sig)) {
      errors.push(`${label}: duplicate (tool_or_feature, description) signature`);
    }
    seenSignatures.add(sig);

    // 3. Valid enums & types
    if (!VALID_SEVERITIES.has(c.severity)) {
      errors.push(`${label}: invalid severity "${c.severity}"`);
    }
    if (!VALID_TARGETS.has(c.execution_target)) {
      errors.push(`${label}: invalid execution_target "${c.execution_target}"`);
    }
    if (!VALID_STATUSES.has(c.test_status)) {
      errors.push(`${label}: invalid test_status "${c.test_status}"`);
    }
    if (typeof c.safe_for_production !== 'boolean') {
      errors.push(`${label}: safe_for_production must be boolean`);
    }
    if (typeof c.requires_scientific_review !== 'boolean') {
      errors.push(`${label}: requires_scientific_review must be boolean`);
    }

    // 4. Loophole A — Objective expected_result oracle + non-terse steps + failure_condition
    if (typeof c.expected_result === 'string') {
      const exp = c.expected_result.trim();
      if (exp.length < 18) {
        errors.push(`${label}: expected_result too short ("${exp}")`);
      }
      if (FORBIDDEN_VAGUE_PHRASES_RE.test(exp)) {
        errors.push(`${label}: expected_result contains forbidden vague phrasing ("${exp}")`);
      }
      if (!OBJECTIVE_ORACLE_RE.test(exp)) {
        errors.push(`${label}: expected_result lacks an objective measurable/observable oracle ("${exp}")`);
      }
    }
    if (typeof c.steps === 'string' && c.steps.trim().length < 20) {
      errors.push(`${label}: under-specified steps "${c.steps}"`);
    }
    if (typeof c.failure_condition === 'string' && c.failure_condition.trim().length < 15) {
      errors.push(`${label}: missing or weak failure_condition`);
    }

    // 5. Loophole D — Scientific-review evidence & execution guard
    if (c.scientific_review_approved === true) {
      const ev = typeof c.scientific_review_evidence === 'string' ? c.scientific_review_evidence.trim() : '';
      if (!ev) {
        errors.push(
          `${label}: scientific-review guard — scientific_review_approved=true requires non-empty scientific_review_evidence ("Reviewer: <name> | Date: YYYY-MM-DD | Ref: <ref>")`
        );
      } else if (!SCIENTIFIC_REVIEW_EVIDENCE_RE.test(ev)) {
        errors.push(
          `${label}: scientific-review guard — scientific_review_evidence must follow "Reviewer: <name> | Date: YYYY-MM-DD | Ref: <ref>" format`
        );
      }
    }
    if (c.requires_scientific_review === true && c.test_status === 'Implemented and executed') {
      if (c.scientific_review_approved !== true) {
        errors.push(
          `${label}: scientific-review guard — requires_scientific_review=true cannot be "Implemented and executed" without scientific_review_approved=true and valid scientific_review_evidence`
        );
      }
    }

    // 6. Loophole B & C — implemented_in file existence & duplicate/overlapping mapping detection
    const isImplemented = typeof c.test_status === 'string' && c.test_status.startsWith('Implemented');
    if (isImplemented) {
      if (!c.implemented_in || typeof c.implemented_in !== 'string' || !c.implemented_in.trim()) {
        errors.push(`${label}: status "${c.test_status}" requires non-empty implemented_in reference`);
      } else {
        if (LEGACY_BROKEN_SUITE_RE.test(c.implemented_in)) {
          errors.push(`${label}: must not credit broken legacy script "${c.implemented_in}"`);
        }
        const sepIdx = c.implemented_in.indexOf('::');
        if (sepIdx <= 0) {
          errors.push(`${label}: implemented_in must follow "<file> :: <specific test/assertion>" format ("${c.implemented_in}")`);
        } else {
          const refFile = c.implemented_in.slice(0, sepIdx).trim();
          const refAssertion = c.implemented_in.slice(sepIdx + 2).trim();
          if (!refAssertion) {
            errors.push(`${label}: implemented_in missing named test/assertion after "::"`);
          }

          // Loophole B: real file existence check (never silently pass when backend lookup fails)
          if (refFile.startsWith('api/')) {
            if (!backendLookup || !backendLookup.ok) {
              if (!reportedBackendUnavailable) {
                errors.push(
                  `${label}: backend file validation failed — ${backendLookup?.error || 'backend directory lookup not provided'}`
                );
                reportedBackendUnavailable = true;
              }
            } else if (!backendLookup.files.has(refFile)) {
              errors.push(`${label}: backend implemented_in file does not exist ("${refFile}" via ${backendLookup.source})`);
            }
          } else {
            const fullPath = path.resolve(rootDir, refFile);
            if (!fs.existsSync(fullPath)) {
              errors.push(`${label}: frontend implemented_in file does not exist ("${refFile}")`);
            }
          }

          // Loophole C: exact duplicate implementation mapping
          const normKey = `${refFile.toLowerCase()} :: ${refAssertion.toLowerCase()}`;
          if (seenExactImpl.has(normKey)) {
            errors.push(`${label}: duplicate implemented_in mapping already claimed by ${seenExactImpl.get(normKey)} ("${c.implemented_in}")`);
          } else {
            seenExactImpl.set(normKey, c.test_id);
          }

          // Loophole C: overlapping case-number range within same file
          const caseNums = extractCaseNumbers(refAssertion);
          if (caseNums.size > 0) {
            if (!seenFileCaseNums.has(refFile)) seenFileCaseNums.set(refFile, new Map());
            const numMap = seenFileCaseNums.get(refFile);
            for (const n of caseNums) {
              if (numMap.has(n)) {
                errors.push(`${label}: overlapping case mapping in "${refFile}" — Case ${n} already claimed by ${numMap.get(n)}`);
              } else {
                numMap.set(n, c.test_id);
              }
            }
          }
        }
      }
    } else if (c.implemented_in !== null) {
      errors.push(`${label}: non-implemented status "${c.test_status}" must have implemented_in=null`);
    }

    // 7. Execution target vs safe_for_production consistency
    if (c.execution_target === 'staging_qa_write' && c.safe_for_production === true) {
      errors.push(`${label}: contradictory metadata — staging_qa_write cannot be safe_for_production=true`);
    }
    if (c.execution_target === 'live_prod_readonly' && c.safe_for_production === false) {
      errors.push(`${label}: contradictory metadata — live_prod_readonly must be safe_for_production=true`);
    }
    if (c.execution_target === 'ci_offline' && c.safe_for_production === false) {
      errors.push(`${label}: contradictory metadata — ci_offline must be safe_for_production=true`);
    }
  }

  if (checkRequiredTools) {
    const presentTools = new Set(cases.map((c) => c.tool_or_feature));
    for (const t of REQUIRED_TOOLS) {
      if (!presentTools.has(t)) {
        errors.push(`Missing required tool coverage: ${t}`);
      }
    }
  }

  return errors;
}

function runSelfTest(defaultBackendLookup) {
  const base = {
    test_id: 'NEG-001',
    category: 'Scientific Correctness',
    tool_or_feature: 'GC Content',
    description: 'Synthetic valid baseline case',
    preconditions: 'GC logic loaded',
    steps: '1. Submit "ATGC" to GC calculator and read GC%.',
    expected_result: 'GC === 50.00% and length === 4 bp',
    assertion_method: 'Exact numeric equality',
    failure_condition: 'GC% != 50.00% or length != 4',
    severity: 'High',
    execution_layer: 'Frontend Unit/Scientific (Node)',
    execution_target: 'ci_offline',
    safe_for_production: true,
    requires_qa_account_or_data: 'None',
    test_status: 'Planned',
    implemented_in: null,
    requires_scientific_review: false,
  };

  // Create a temporary valid BACKEND_DIR fixture for portable testing (cleaned up in finally)
  const tmpBackendRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bioanalyzer-backend-test-'));
  const tmpApiDir = path.join(tmpBackendRoot, 'api');
  fs.mkdirSync(tmpApiDir, { recursive: true });
  fs.writeFileSync(path.join(tmpApiDir, 'validate_sample_portable.py'), '# fixture\n', 'utf8');

  try {
    const validConfiguredLookup = resolveBackendApiFiles({ backendDir: tmpBackendRoot, allowWslFallback: false });
    const missingConfiguredLookup = resolveBackendApiFiles({
      backendDir: path.join(tmpBackendRoot, 'does-not-exist'),
      allowWslFallback: false,
    });
    const unavailableWslLookup = resolveBackendApiFiles({ backendDir: '', allowWslFallback: false });

    const selfTests = [
      {
        name: 'Loophole A1: rejects forbidden vague phrase ("works properly")',
        cases: [{ ...base, expected_result: 'The GC Content calculator works properly on all inputs' }],
        backendLookup: defaultBackendLookup,
        expectMatch: /forbidden vague phrasing/i,
      },
      {
        name: 'Loophole A2: rejects subjective prose lacking measurable oracle',
        cases: [{ ...base, expected_result: 'The screen updates smoothly for the researcher without issue' }],
        backendLookup: defaultBackendLookup,
        expectMatch: /lacks an objective measurable\/observable oracle/i,
      },
      {
        name: 'Loophole B1: rejects fabricated frontend implemented_in path',
        cases: [{ ...base, test_status: 'Implemented and executed', implemented_in: 'validate-does-not-exist.mjs :: Case 1' }],
        backendLookup: defaultBackendLookup,
        expectMatch: /frontend implemented_in file does not exist/i,
      },
      {
        name: 'Loophole B2: rejects fabricated backend api/ implemented_in path',
        cases: [{ ...base, test_status: 'Implemented and executed', implemented_in: 'api/validate_nonexistent.py :: Case 1' }],
        backendLookup: defaultBackendLookup,
        expectMatch: /backend implemented_in file does not exist/i,
      },
      {
        name: 'Loophole C1: rejects exact duplicate implemented_in mapping',
        cases: [
          { ...base, test_id: 'NEG-C1A', description: 'Case A', test_status: 'Implemented and executed', implemented_in: 'validate-all-15-tools.mjs :: Tool 1 (GC Content)' },
          { ...base, test_id: 'NEG-C1B', description: 'Case B', test_status: 'Implemented and executed', implemented_in: 'validate-all-15-tools.mjs :: Tool 1 (GC Content)' },
        ],
        backendLookup: defaultBackendLookup,
        expectMatch: /duplicate implemented_in mapping/i,
      },
      {
        name: 'Loophole C2: rejects overlapping case range in same file (Cases 1-10 vs Case 8)',
        cases: [
          { ...base, test_id: 'NEG-C2A', description: 'Case A', test_status: 'Implemented and executed', implemented_in: 'validate-mutation-timeline.mjs :: Cases 1-10' },
          { ...base, test_id: 'NEG-C2B', description: 'Case B', test_status: 'Implemented and executed', implemented_in: 'validate-mutation-timeline.mjs :: Case 8 (Missing auth)' },
        ],
        backendLookup: defaultBackendLookup,
        expectMatch: /overlapping case mapping.*Case 8/i,
      },
      {
        name: 'Loophole D1: rejects requires_scientific_review=true with missing approval',
        cases: [{
          ...base,
          requires_scientific_review: true,
          test_status: 'Implemented and executed',
          implemented_in: 'validate-all-15-tools.mjs :: Tool 1 (GC Content)',
        }],
        backendLookup: defaultBackendLookup,
        expectMatch: /scientific-review guard.*without scientific_review_approved=true/i,
      },
      {
        name: 'Loophole D2a: rejects scientific_review_approved=true with missing/blank evidence',
        cases: [{
          ...base,
          requires_scientific_review: true,
          scientific_review_approved: true,
          scientific_review_evidence: '   ',
          test_status: 'Implemented and executed',
          implemented_in: 'validate-all-15-tools.mjs :: Tool 1 (GC Content)',
        }],
        backendLookup: defaultBackendLookup,
        expectMatch: /requires non-empty scientific_review_evidence/i,
      },
      {
        name: 'Loophole D2b: rejects scientific_review_approved=true with malformed evidence lacking Reviewer/Date/Ref',
        cases: [{
          ...base,
          requires_scientific_review: true,
          scientific_review_approved: true,
          scientific_review_evidence: 'Looks good to me',
          test_status: 'Implemented and executed',
          implemented_in: 'validate-all-15-tools.mjs :: Tool 1 (GC Content)',
        }],
        backendLookup: defaultBackendLookup,
        expectMatch: /must follow "Reviewer: <name> \| Date: YYYY-MM-DD \| Ref: <ref>"/i,
      },
      {
        name: 'Loophole D3 (positive): accepts scientific_review_approved=true with valid documented evidence',
        cases: [{
          ...base,
          requires_scientific_review: true,
          scientific_review_approved: true,
          scientific_review_evidence: 'Reviewer: Dr. A. Researcher | Date: 2026-12-11 | Ref: openmm-termini-benchmark-v1',
          test_status: 'Implemented and executed',
          implemented_in: 'validate-all-15-tools.mjs :: Tool 1 (GC Content)',
        }],
        backendLookup: defaultBackendLookup,
        expectZeroErrors: true,
      },
      {
        name: 'Portability E1 (positive): valid configured BACKEND_DIR accepts existing api/ file',
        cases: [{
          ...base,
          test_status: 'Implemented and executed',
          implemented_in: 'api/validate_sample_portable.py :: Case 1 (Portable check)',
        }],
        backendLookup: validConfiguredLookup,
        expectZeroErrors: true,
      },
      {
        name: 'Portability E2: missing configured BACKEND_DIR fails clearly (no silent pass)',
        cases: [{
          ...base,
          test_status: 'Implemented and executed',
          implemented_in: 'api/validate_sample_portable.py :: Case 1 (Portable check)',
        }],
        backendLookup: missingConfiguredLookup,
        expectMatch: /Configured BACKEND_DIR does not contain a valid api\/ directory/i,
      },
      {
        name: 'Portability E3: unset BACKEND_DIR + unavailable WSL fails clearly (no silent pass)',
        cases: [{
          ...base,
          test_status: 'Implemented and executed',
          implemented_in: 'api/validate_sample_portable.py :: Case 1 (Portable check)',
        }],
        backendLookup: unavailableWslLookup,
        expectMatch: /Backend API directory is unavailable/i,
      },
      {
        name: 'Contradictory execution_target vs safe_for_production rejected',
        cases: [{ ...base, execution_target: 'staging_qa_write', safe_for_production: true }],
        backendLookup: defaultBackendLookup,
        expectMatch: /contradictory metadata/i,
      },
    ];

    let passed = 0;
    for (const t of selfTests) {
      const errs = validateInventory(t.cases, { backendLookup: t.backendLookup, checkRequiredTools: false });
      const ok = t.expectZeroErrors ? errs.length === 0 : errs.some((e) => t.expectMatch.test(e));
      if (ok) {
        console.log(`[PASS] ${t.name}`);
        passed++;
      } else {
        console.error(`[FAIL] ${t.name} — got errors: ${JSON.stringify(errs)}`);
      }
    }
    console.log(`\nValidator Self-Test Summary: ${passed}/${selfTests.length} PASSED`);
    if (passed !== selfTests.length) process.exit(1);
  } finally {
    fs.rmSync(tmpBackendRoot, { recursive: true, force: true });
  }
}

const backendLookup = resolveBackendApiFiles();

if (process.argv.includes('--self-test')) {
  runSelfTest(backendLookup);
  process.exit(0);
}

const allCases = [...TOOL_CASES, ...PLATFORM_CASES];
const errors = validateInventory(allCases, { backendLookup, checkRequiredTools: true });

if (errors.length > 0) {
  console.error(`[FAIL] Strict inventory validation failed with ${errors.length} error(s):`);
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}

function countBy(list, key) {
  const map = {};
  for (const item of list) {
    const val = String(item[key]);
    map[val] = (map[val] || 0) + 1;
  }
  return map;
}

const TOOL_SET = new Set(REQUIRED_TOOLS);
const toolCount = allCases.filter((c) => TOOL_SET.has(c.tool_or_feature)).length;
const platformCount = allCases.length - toolCount;

const summary = {
  total_cases: allCases.length,
  tool_cases: toolCount,
  platform_cases: platformCount,
  by_category: countBy(allCases, 'category'),
  by_tool_or_feature: countBy(allCases, 'tool_or_feature'),
  by_severity: countBy(allCases, 'severity'),
  by_execution_layer: countBy(allCases, 'execution_layer'),
  by_execution_target: countBy(allCases, 'execution_target'),
  by_safe_for_production: countBy(allCases, 'safe_for_production'),
  by_test_status: countBy(allCases, 'test_status'),
  flagged_for_scientific_review: allCases.filter((c) => c.requires_scientific_review).map((c) => c.test_id),
};

if (!process.argv.includes('--validate-only')) {
  const outDir = path.resolve(process.cwd(), 'docs', 'phase7');
  fs.mkdirSync(outDir, { recursive: true });

  // 1. Write JSON
  const jsonPath = path.join(outDir, 'test-inventory.json');
  fs.writeFileSync(jsonPath, JSON.stringify({ summary, cases: allCases }, null, 2) + '\n', 'utf8');

  // 2. Write RFC-4180 CSV
  function csvEscape(v) {
    const s = v === null || v === undefined ? '' : String(v);
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }
  const csvLines = [
    REQUIRED_FIELDS.map(csvEscape).join(','),
    ...allCases.map((c) => REQUIRED_FIELDS.map((f) => csvEscape(c[f])).join(',')),
  ];
  const csvPath = path.join(outDir, 'test-inventory.csv');
  fs.writeFileSync(csvPath, csvLines.join('\n') + '\n', 'utf8');
}

console.log(
  `[PASS] Strictly validated ${allCases.length} distinct cases (${toolCount} tool / ${platformCount} platform; backend=${backendLookup.source}).`
);
console.log(JSON.stringify(summary, null, 2));
