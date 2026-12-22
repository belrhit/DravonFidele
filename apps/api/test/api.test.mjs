import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../dist/app.js';
import { readApiConfig } from '../dist/config.js';

test('GET /v1/health expose seulement le statut et limite CORS à l’origine configurée', async (t) => {
  const config = readApiConfig({});
  const app = await createApp(config);
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();

  const health = await globalThis.fetch(`${base}/v1/health`, {
    headers: { origin: config.webOrigin },
  });
  assert.equal(health.status, 200);
  assert.equal(
    health.headers.get('access-control-allow-origin'),
    config.webOrigin,
  );
  assert.equal(health.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await health.json(), { status: 'ok' });

  const other = await globalThis.fetch(`${base}/v1/health`, {
    headers: { origin: 'https://example.invalid' },
  });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
  await other.arrayBuffer();

  const unversioned = await globalThis.fetch(`${base}/health`);
  assert.equal(unversioned.status, 404);
  await unversioned.arrayBuffer();
});

test('la configuration rejette les ports et origines invalides', () => {
  assert.throws(() => readApiConfig({ API_PORT: '0' }), /API_PORT/);
  assert.throws(() => readApiConfig({ WEB_PORT: '65536' }), /WEB_PORT/);
  for (const origin of ['*', 'file:///tmp', 'http://localhost:3000/path']) {
    assert.throws(() => readApiConfig({ WEB_ORIGIN: origin }), /WEB_ORIGIN/);
  }
});

test('les ports locaux et l’origine par défaut suivent la configuration', () => {
  assert.deepEqual(readApiConfig({}), {
    port: 4404,
    webOrigin: 'http://127.0.0.1:3404',
  });
  assert.deepEqual(readApiConfig({ API_PORT: '4405', WEB_PORT: '3405' }), {
    port: 4405,
    webOrigin: 'http://127.0.0.1:3405',
  });
});
