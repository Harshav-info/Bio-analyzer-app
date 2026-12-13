import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const expoRoot = path.resolve(scriptDir, '..');
const distDir = path.resolve(process.cwd(), 'dist');
const indexPath = path.join(distDir, 'index.html');
const faviconSrcPath = path.join(expoRoot, 'assets', 'favicon.svg');
const faviconDestPath = path.join(distDir, 'favicon.svg');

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

function injectFaviconLink(html, faviconHref) {
  const linkTag = `<link rel="icon" type="image/svg+xml" href="${faviconHref}" />`;
  const cspContent = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co http://127.0.0.1:8000 http://localhost:8000",
    "frame-src 'self' blob: data:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
  ].join('; ');
  const securityMeta =
    `<meta name="referrer" content="no-referrer" />\n` +
    `    <meta http-equiv="Content-Security-Policy" content="${cspContent}" />`;
  // Remove any pre-existing icon link tags or security meta tags so repeated runs stay strictly idempotent
  let cleaned = html.replace(
    /[ \t]*<link\b[^>]*\brel=(["'])(?:shortcut\s+)?icon\1[^>]*\/?>[ \t]*\r?\n?/gi,
    ''
  );
  cleaned = cleaned.replace(
    /[ \t]*<meta\b[^>]*(?:name=(["'])referrer\1|http-equiv=(["'])Content-Security-Policy\2)[^>]*\/?>[ \t]*\r?\n?/gi,
    ''
  );
  if (!/<\/head>/i.test(cleaned)) {
    console.error('[FAIL] dist/index.html is missing a closing </head> tag.');
    process.exit(1);
  }
  return cleaned.replace(/<\/head>/i, `    ${linkTag}\n    ${securityMeta}\n  </head>`);
}

function validateFaviconInHtml(filePath, label, expectedHref) {
  const content = fs.readFileSync(filePath, 'utf8');
  const expectedTag = `<link rel="icon" type="image/svg+xml" href="${expectedHref}" />`;
  const exactMatches = content.split(expectedTag).length - 1;
  const anyIconMatches = (content.match(/<link\b[^>]*\brel=(["'])(?:shortcut\s+)?icon\1[^>]*>/gi) || []).length;

  if (exactMatches !== 1 || anyIconMatches !== 1) {
    console.error(
      `[FAIL] ${label} must contain exactly one favicon declaration "${expectedTag}" ` +
        `(found exact=${exactMatches}, total icon links=${anyIconMatches}).`
    );
    process.exit(1);
  }
  if (/href=(["'])[^"']*\/favicon\.ico\1/i.test(content) || /href=(["'])\/\/favicon\.svg\1/i.test(content)) {
    console.error(`[FAIL] ${label} contains an invalid root /favicon.ico or double-slash favicon reference.`);
    process.exit(1);
  }
}

if (!fs.existsSync(indexPath)) {
  console.error('[FAIL] dist/index.html not found. Run `npx expo export --platform web` first.');
  process.exit(1);
}

if (!fs.existsSync(faviconSrcPath)) {
  console.error(`[FAIL] Favicon source asset not found: ${faviconSrcPath}`);
  process.exit(1);
}

const baseUrl = normalizeBaseUrl(process.env.EXPO_BASE_URL) || normalizeBaseUrl(process.env.BASE_URL);
const faviconHref = baseUrl ? `${baseUrl}/favicon.svg` : '/favicon.svg';

// 1. Copy favicon asset into dist/ and verify non-empty
fs.mkdirSync(distDir, { recursive: true });
fs.copyFileSync(faviconSrcPath, faviconDestPath);
const faviconStats = fs.statSync(faviconDestPath);
if (!faviconStats.isFile() || faviconStats.size === 0) {
  console.error('[FAIL] dist/favicon.svg is missing or empty.');
  process.exit(1);
}

// 2. Inject subpath-aware favicon link idempotently into dist/index.html
const rawHtml = fs.readFileSync(indexPath, 'utf8');
const html = injectFaviconLink(rawHtml, faviconHref);
fs.writeFileSync(indexPath, html, 'utf8');

// 3. Create .nojekyll so GitHub Pages serves underscore-prefixed `_expo/` assets
const nojekyllPath = path.join(distDir, '.nojekyll');
fs.writeFileSync(nojekyllPath, '', 'utf8');

// 4. Copy updated index.html -> 404.html for GitHub Pages SPA direct-route / refresh fallback
const fallbackPath = path.join(distDir, '404.html');
fs.writeFileSync(fallbackPath, html, 'utf8');

// 5. Verify asset paths match configured baseUrl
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

// 6. Validate favicon presence and uniqueness in both dist/index.html and dist/404.html
validateFaviconInHtml(indexPath, 'dist/index.html', faviconHref);
validateFaviconInHtml(fallbackPath, 'dist/404.html', faviconHref);

console.log(`[PASS] Verified dist/favicon.svg (${faviconStats.size} bytes) and icon link "${faviconHref}" in index.html & 404.html`);
console.log('[PASS] Generated dist/.nojekyll and dist/404.html');
