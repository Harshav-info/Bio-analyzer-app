import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const apiPath = path.resolve('src/services/helixbotApi.ts');
const ctxPath = path.resolve('src/context/BioAnalyzerContext.tsx');
const appPath = path.resolve('App.tsx');

const apiSource = fs.readFileSync(apiPath, 'utf8');
const ctxSource = fs.readFileSync(ctxPath, 'utf8');
const appSource = fs.readFileSync(appPath, 'utf8');

function transpile(src) {
  return ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
}

const mockRequire = (id) => {
  if (id === '../lib/supabase') {
    return {
      supabase: {
        auth: {
          getSession: async () => ({ data: { session: { access_token: 'tok-test' } }, error: null }),
          refreshSession: async () => ({ data: { session: null }, error: new Error('no refresh') }),
        },
      },
    };
  }
  if (id === '../context/BioAnalyzerContext') {
    return {};
  }
  return require(id);
};

const apiMod = { exports: {} };
new Function('exports', 'module', 'require', transpile(apiSource))(apiMod.exports, apiMod, mockRequire);

const {
  HelixBotApiError,
  buildHelixBotChatRequest,
  sendHelixBotMessage,
  HELIXBOT_MAX_MESSAGE_CHARS,
} = apiMod.exports;

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log(`PASS: ${name}`);
  passed += 1;
}

await test('buildHelixBotChatRequest rejects empty or oversized messages and trims history to 12 turns', () => {
  assert.throws(() => buildHelixBotChatRequest({ message: '   ' }), (e) => e instanceof HelixBotApiError && e.kind === 'validation');
  assert.throws(
    () => buildHelixBotChatRequest({ message: 'a'.repeat(HELIXBOT_MAX_MESSAGE_CHARS + 1) }),
    (e) => e instanceof HelixBotApiError && e.kind === 'validation'
  );
  const longHistory = Array.from({ length: 16 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `Turn ${i}`,
  }));
  const built = buildHelixBotChatRequest({ message: 'Explain GC%', history: longHistory });
  assert.equal(built.history.length, 12);
  assert.equal(built.history[0].content, 'Turn 4');
});

await test('sendHelixBotMessage sends Bearer JWT + context and parses successful Groq reply', async () => {
  let capturedUrl = '';
  let capturedAuth = '';
  const res = await sendHelixBotMessage({
    message: 'Explain my GC content',
    history: [{ role: 'user', content: 'Hi' }],
    baseUrlOverride: 'http://127.0.0.1:8000',
    accessTokenOverride: 'jwt-abc-123',
    resolvedContext: {
      activeTab: 'gc',
      activeToolLabel: 'GC Content',
      activeSupportsDetailedContext: true,
      availability: 'current',
      activeSnapshot: {
        schemaVersion: '1.0',
        toolKey: 'gc',
        toolLabel: 'GC Content',
        status: 'ready',
        capturedAt: '2026-12-14T18:00:00Z',
        analysisId: null,
        data: { kind: 'generic', summary: { gcPct: 53.85 }, warnings: [], activeError: null },
      },
      preservedSnapshot: null,
      headerIndicator: 'Context: GC Content',
      secondaryIndicator: null,
    },
    fetchImpl: async (url, init) => {
      capturedUrl = String(url);
      capturedAuth = init.headers.Authorization;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'ok',
          reply: '**Observed:** 53.85% GC.',
          model: 'llama-3.3-70b-versatile',
          context_used: { tool_key: 'gc', availability: 'current', analysis_id: null },
          usage: { input_tokens: 100, output_tokens: 20 },
          latency_ms: 42.1,
          disclaimer: 'Verify against literature.',
        }),
      };
    },
  });
  assert.equal(capturedUrl, 'http://127.0.0.1:8000/api/v1/helixbot/chat');
  assert.equal(capturedAuth, 'Bearer jwt-abc-123');
  assert.equal(res.model, 'llama-3.3-70b-versatile');
  assert.match(res.reply, /53\.85%/);
});

await test('sendHelixBotMessage maps 401, 429, 503, 504, malformed JSON, and missing URL cleanly', async () => {
  await assert.rejects(
    () => sendHelixBotMessage({ message: 'Hi', baseUrlOverride: '' }),
    (e) => e instanceof HelixBotApiError && e.kind === 'config'
  );

  for (const [status, expectedKind] of [
    [401, 'auth'],
    [429, 'rate_limit'],
    [503, 'unavailable'],
    [504, 'timeout'],
  ]) {
    await assert.rejects(
      () =>
        sendHelixBotMessage({
          message: 'Hi',
          baseUrlOverride: 'http://127.0.0.1:8000',
          accessTokenOverride: 'tok',
          fetchImpl: async () => ({ ok: false, status, json: async () => ({ detail: 'err' }) }),
        }),
      (e) => e instanceof HelixBotApiError && e.kind === expectedKind
    );
  }

  await assert.rejects(
    () =>
      sendHelixBotMessage({
        message: 'Hi',
        baseUrlOverride: 'http://127.0.0.1:8000',
        accessTokenOverride: 'tok',
        fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ unexpected: true }) }),
      }),
    (e) => e instanceof HelixBotApiError && e.kind === 'server'
  );
});

await test('App.tsx AIAssistant includes loading, error, clear, Markdown formatting, and responsive drawer', () => {
  for (const marker of [
    'helixbot-loading',
    'helixbot-error',
    'helixbot-clear-button',
    'FormattedReplyText',
    'chatSheetDesktop',
    'disabled={!input.trim() || loading}',
  ]) {
    assert.ok(appSource.includes(marker), `Missing AIAssistant marker: ${marker}`);
  }
});

await test('All 15 tools publish concise structured context to BioAnalyzerContextProvider and AIAssistant supports Clear Context', () => {
  for (const key of ['gc', 'rc', 'trans', 'align', 're', 'orf', 'primer', 'codon', 'mw', 'fasta', 'pdb', 'motif', 'phylo', 'dock', 'mutant']) {
    assert.ok(
      ctxSource.includes(`${key}:`) && ctxSource.includes('supportsDetailedContext: true'),
      `Expected ${key} detailed context enabled`
    );
    assert.ok(
      appSource.includes(`publishToolContext('${key}'`),
      `Expected publishToolContext('${key}') in App.tsx`
    );
  }
  assert.ok(appSource.includes('helixbot-clear-context-button'));
  assert.ok(ctxSource.includes('Context: No analysis results available'));
});

console.log(`\nHelixBot Groq Frontend Validation Summary: ${passed}/5 tests passed.`);
