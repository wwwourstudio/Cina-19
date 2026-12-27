import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';

test('inert production server only reports Dojo unavailable and serves existing interfaces', { timeout: 30000 }, async () => {
  const holder = net.createServer();
  holder.listen(0, '127.0.0.1');
  await once(holder, 'listening');
  const port = holder.address().port;
  await new Promise((resolve) => holder.close(resolve));
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts', '--port', String(port)], {
    // Deliberately do not inherit private, provider, SQL or auth variables.
    env: { PATH: process.env.PATH, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const origin = `http://127.0.0.1:${port}`;
  let diagnostic = '';
  child.stderr.on('data', (chunk) => { diagnostic += chunk; });
  try {
    let healthy = false;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) break;
      try { healthy = (await fetch(origin + '/api/health')).ok; } catch {}
      if (healthy) break;
      await delay(100);
    }
    assert.ok(healthy, diagnostic);
    const status = await (await fetch(origin + '/api/ai/status')).json();
    assert.deepEqual(status, { provider: 'dojo', available: false, qualified: false, manual: true });
    for (const endpoint of ['chat','image','video','music','transcribe','ground/search','ground/maps','tts','concierge','site-builder','unknown']) {
      const r = await fetch(origin + '/api/ai/' + endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: 'synthetic boundary check' }) });
      assert.equal(r.status, 503, endpoint);
      const body = await r.json();
      assert.equal(body.provider, 'dojo', endpoint);
      assert.equal(body.code, 'DOJO_UNAVAILABLE', endpoint);
      assert.equal(body.available, false, endpoint);
      assert.match(body.error, /Continue manually/);
      for (const field of ['result', 'audioDataUrl', 'imageUrl', 'videoUrl', 'text', 'plan']) assert.equal(Object.hasOwn(body, field), false, `${endpoint} ${field}`);
    }
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/live?role=director`);
    const [message] = await once(ws, 'message');
    const payload = JSON.parse(message.toString());
    assert.equal(payload.code, 'DOJO_UNAVAILABLE');
    assert.equal(payload.type, 'error');
    const [closeCode] = await once(ws, 'close');
    assert.equal(closeCode, 1013);
    for (const route of ['/', '/Cina', '/Producers', '/About']) {
      const page = await fetch(origin + route);
      assert.equal(page.status, 200, route);
      assert.match(page.headers.get('content-type'), /text\/html/);
    }
    assert.equal((await fetch(origin + '/api/screening-summary')).status, 200);
  } finally {
    child.kill('SIGTERM');
    if (child.exitCode === null) await once(child, 'exit');
  }
});
