import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dojoStatus, dojoUnavailable } from '../src/lib/dojo-boundary.ts';

test('Cina only permits unqualified Dojo identity, not a model dispatch', () => {
  assert.deepEqual(dojoStatus(), { provider: 'dojo', available: false, qualified: false, manual: true });
  const result = dojoUnavailable();
  assert.equal(result.code, 'DOJO_UNAVAILABLE');
  assert.equal(result.manual, true);
  assert.equal(result.available, false);
  assert.match(result.error, /no external AI provider was used/);
  assert.equal(Object.hasOwn(result, 'model'), false);
  assert.equal(Object.hasOwn(result, 'audioDataUrl'), false);
});

test('external dispatch is absent at the backend boundary; non-AI screening remains separate', () => {
  const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.doesNotMatch(server, /GoogleGenAI|@google\/genai|GEMINI_API_KEY|\.generateContent(?:Stream)?\(|\.live\.connect\(|\.interactions\.create\(/);
  assert.equal(Object.hasOwn(manifest.dependencies, '@google/genai'), false);
  assert.match(server, /app\.get\('\/api\/ai\/status'/);
  assert.match(server, /app\.use\('\/api\/ai', [\s\S]*?res\.status\(503\)\.json\(dojoUnavailable\(\)\)/);
  assert.match(server, /wss\.on\('connection', [\s\S]*?clientWs\.close\(1013/);
  assert.match(server, /pathname === '\/ws\/screening'/);
  assert.match(server, /screeningWss\.on\('connection'/);
  for (const route of ['/api/vault/projects','/api/watch/state','/api/orders','/api/auth/session','/api/producers/holdings']) assert.ok(server.includes(route));
});

test('all AI microphone entrypoints gate access on Dojo qualification first', () => {
  const bridge = readFileSync(new URL('../cina-src/studio-ai-bridge.jsx', import.meta.url), 'utf8');
  const concierge = readFileSync(new URL('../src/ai-suite/CinaConciergeWidget.tsx', import.meta.url), 'utf8');
  assert.match(bridge, /status\.provider === "dojo" && status\.available === true && status\.qualified === true/);
  assert.match(bridge, /const startSession = async \(\) => \{[\s\S]*?if \(!\(await hasQualifiedDojo\(\)\)\)[\s\S]*?return;[\s\S]*?getUserMedia/);
  assert.match(bridge, /const toggle = async \(\) => \{[\s\S]*?if \(!\(await hasQualifiedDojo\(\)\)\)[\s\S]*?return;[\s\S]*?getUserMedia/);
  assert.match(concierge, /const startLiveVoice = async \(\) => \{[\s\S]*?status\.provider === 'dojo' && status\.available === true && status\.qualified === true[\s\S]*?catch \{[\s\S]*?return;[\s\S]*?getUserMedia/);
});

test('source has no alternate browser model dispatch or successful simulated core creation fallback', () => {
  for (const path of ['chat.jsx','script.jsx','script-flow.jsx','watch-player-ai.jsx','vault-birth.jsx','generate-v2.jsx']) {
    assert.doesNotMatch(readFileSync(new URL('../cina-src/' + path, import.meta.url), 'utf8'), /window\.claude|claude\.complete/);
  }
  const gen = readFileSync(new URL('../cina-src/generate-v2.jsx', import.meta.url), 'utf8');
  assert.match(gen, /No clip was rendered/);
  assert.doesNotMatch(gen, /Fallback preview ready|4 variants ready/);
  const score = readFileSync(new URL('../cina-src/score.jsx', import.meta.url), 'utf8');
  assert.match(score, /Dojo music unavailable\. No audio was generated/);
  const board = readFileSync(new URL('../cina-src/storyboard.jsx', import.meta.url), 'utf8');
  assert.match(board, /No frame was generated/);
  assert.match(board, /No take was rendered/);
  const vault = readFileSync(new URL('../cina-src/vault-v2.jsx', import.meta.url), 'utf8');
  assert.match(vault, /No motion take was created/);
  assert.doesNotMatch(vault, /exportWebmReel/);
});
