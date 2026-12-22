import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tenantListQuery } from '../dist/platform/platform-query.js';
import { readPlatformLocal } from '../dist/platform/platform-config.js';

test('le mode plateforme est explicite et refusé en production ou hors boucle locale', () => {
  const origin = 'http://127.0.0.1:3404';
  assert.equal(readPlatformLocal({}, origin), false);
  assert.equal(
    readPlatformLocal({ PLATFORM_ADMIN_LOCAL: 'true' }, origin),
    true,
  );
  assert.throws(() =>
    readPlatformLocal(
      { PLATFORM_ADMIN_LOCAL: 'true', NODE_ENV: 'production' },
      origin,
    ),
  );
  assert.throws(() =>
    readPlatformLocal(
      { PLATFORM_ADMIN_LOCAL: 'true' },
      'https://example.invalid',
    ),
  );
});

test('la pagination impose une liste de paramètres et des limites strictes', () => {
  assert.deepEqual(tenantListQuery({}), {
    status: undefined,
    offset: 0,
    limit: 20,
  });
  assert.deepEqual(
    tenantListQuery({ status: 'active', offset: '2', limit: '4' }),
    { status: 'active', offset: 2, limit: 4 },
  );
  for (const bad of [
    { role: 'platform_admin' },
    { tenantId: 'x' },
    { offset: '10001' },
    { limit: '51' },
    { limit: ['1', '2'] },
    { limit: '1.0' },
    { status: '%' },
  ]) {
    assert.throws(() => tenantListQuery(bad), { status: 400 });
  }
});
