import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
const indexPath = path.join(distDir, 'index.html');

function normalizeBaseUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let val = raw.trim();
  if (!val || val === '/') return '';
  if (/^https?:\/\//i.test(val)) {
    try {
      val = new URL(val).pathname;
    } catch {
      return '';
    }
  }
  val = val.replace(/\/+$/, '');
  if (!val || val === '/') return '';
  return val.startsWith('/') ? val : `/${val}`;
}

if (!fs.existsSync(indexPath)) {
  console.error('[FAIL] dist/index.html not found. Run `npx expo export --platform web` first.');
  process.exit(1);
}

const baseUrl = normalizeBaseUrl(process.env.EXPO_BASE_URL) || normalizeBaseUrl(process.env.BASE_URL);
const html = fs.readFileSync(indexPath, 'utf8');

// 1. Create .nojekyll so GitHub Pages serves underscore-prefixed `_expo/` assets
const nojekyllPath = path.join(distDir, '.nojekyll');
fs.writeFileSync(nojekyllPath, '', 'utf8');

// 2. Copy index.html -> 404.html for GitHub Pages SPA direct-route / refresh fallback
const fallbackPath = path.join(distDir, '404.html');
fs.writeFileSync(fallbackPath, html, 'utf8');

// 3. Verify asset paths match configured baseUrl
if (baseUrl) {
  const expectedPrefix = `${baseUrl}/_expo/`;
  if (!html.includes(expectedPrefix)) {
    console.error(`[FAIL] dist/index.html does not reference expected subpath prefix "${expectedPrefix}".`);
    process.exit(1);
  }
  if (/src="\/_expo\//.test(html) || /href="\/_expo\//.test(html)) {
    console.error('[FAIL] dist/index.html still contains root-absolute "/_expo/" asset paths.');
    process.exit(1);
  }
  console.log(`[PASS] Verified subpath asset prefix "${expectedPrefix}" in dist/index.html`);
} else {
  if (!html.includes('/_expo/')) {
    console.error('[FAIL] dist/index.html does not contain expected "/_expo/" bundle reference.');
    process.exit(1);
  }
  console.log('[PASS] Verified root web bundle reference in dist/index.html');
}

console.log('[PASS] Generated dist/.nojekyll and dist/404.html');
