import { spawnSync } from 'node:child_process';

const SUITES = [
  'validate-all-15-tools.mjs',
  'validate-core-sequence-offline.mjs',
  'validate-advanced-tools-offline.mjs',
  'validate-platform-offline.mjs',
  'validate-orf-six-frame.mjs',
  'validate-primer-designer.mjs',
  'validate-mutant-viewer-integration.mjs',
  'validate-mutation-animation.mjs',
  'validate-mutation-timeline.mjs',
  'validate-docking-frontend.mjs',
  'validate-helixbot-context.mjs',
];

let failed = 0;
for (const suite of SUITES) {
  console.log(`\n=== Running ${suite} ===`);
  const res = spawnSync(process.execPath, [suite], { stdio: 'inherit' });
  if (res.status !== 0) {
    console.error(`[FAIL] ${suite} exited with code ${res.status}`);
    failed += 1;
  }
}

console.log(`\nFrontend Validation Summary: ${SUITES.length - failed}/${SUITES.length} suites passed.`);
if (failed > 0) process.exit(1);
