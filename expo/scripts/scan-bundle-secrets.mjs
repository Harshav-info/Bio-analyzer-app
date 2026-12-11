import fs from 'node:fs';
import path from 'node:path';

/**
 * Scans frontend source and exported web bundle (dist/) for accidentally exposed secrets
 * or forbidden client-side AI/backend key patterns. Never prints secret values.
 */

const RULES = [
  { name: 'Forbidden EXPO_PUBLIC_GROQ_API_KEY reference', regex: /EXPO_PUBLIC_GROQ_API_KEY/g },
  { name: 'Groq API key prefix (gsk_)', regex: /\bgsk_[A-Za-z0-9]{20,}/g },
  { name: 'Google/Gemini API key pattern (AIza...)', regex: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { name: 'Forbidden GOOGLE_API_KEY reference in bundle', regex: /\bGOOGLE_API_KEY\b/g, distOnly: true },
  { name: 'Forbidden SUPABASE_SERVICE_ROLE_KEY reference', regex: /\bSUPABASE_SERVICE_ROLE_KEY\b/g },
  { name: 'Supabase service_role JWT claim', regex: /"role"\s*:\s*"service_role"/g },
  { name: 'Private key block', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  { name: 'GitHub PAT token', regex: /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,})\b/g },
  { name: 'OpenAI/Anthropic secret key prefix', regex: /\bsk-(?:proj-|ant-)[A-Za-z0-9_-]{20,}\b/g },
];

const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.html', '.json', '.css', '.map']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

const root = process.cwd();
const targets = [
  ...walk(path.join(root, 'dist')).map((f) => ({ file: f, isDist: true })),
  ...walk(path.join(root, 'src')).map((f) => ({ file: f, isDist: false })),
  { file: path.join(root, 'App.tsx'), isDist: false },
].filter((t) => fs.existsSync(t.file));

if (!targets.some((t) => t.isDist)) {
  console.warn('[WARN] dist/ directory has no exported web assets yet — scanning source files only.');
}

const findings = [];

for (const { file, isDist } of targets) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  for (const rule of RULES) {
    if (rule.distOnly && !isDist) continue;
    rule.regex.lastIndex = 0;
    const match = rule.regex.exec(content);
    if (match) {
      findings.push({ file: rel, rule: rule.name, offset: match.index });
    }
  }
}

console.log(`Scanned ${targets.length} file(s) (${targets.filter((t) => t.isDist).length} in dist/).`);

if (findings.length > 0) {
  console.error(`[FAIL] Detected ${findings.length} potential secret/key exposure(s):`);
  for (const f of findings) {
    console.error(`  - ${f.file} (offset ${f.offset}): ${f.rule}`);
  }
  process.exit(1);
}

console.log('[PASS] No exposed secrets or forbidden frontend key patterns detected.');
