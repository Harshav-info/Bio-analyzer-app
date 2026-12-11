import { spawnSync } from 'node:child_process';

const env = {
  ...process.env,
  EXPO_BASE_URL: process.env.EXPO_BASE_URL || '/Bio-analyzer-app',
};

function run(cmd, args, useShell = false) {
  const res = spawnSync(cmd, args, {
    stdio: 'inherit',
    env,
    shell: useShell,
  });
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

console.log(`Building Expo Web for GitHub Pages subpath: ${env.EXPO_BASE_URL}`);
run('npx', ['expo', 'export', '--platform', 'web', '--clear'], process.platform === 'win32');
run(process.execPath, ['scripts/postexport-web.mjs'], false);
run(process.execPath, ['scripts/scan-bundle-secrets.mjs'], false);
