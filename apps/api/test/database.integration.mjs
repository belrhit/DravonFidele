import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { URL } from 'node:url';
import { createApp } from '../dist/app.js';
import { readApiConfig } from '../dist/config.js';
import { Database } from '../dist/database.js';
import { isolatedDatabase } from './support/isolated-database.mjs';

test('migrations PostgreSQL et relations multi-tenant depuis un schéma vierge', async (t) => {
  const entries = await readdir(
    new URL('../prisma/migrations/', import.meta.url),
    {
      withFileTypes: true,
    },
  );
  const expectedMigrations = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  assert.ok(expectedMigrations.length > 0, 'Aucune migration dans le dépôt.');

  const url = await isolatedDatabase(t);
  const app = await createApp(readApiConfig({}), url);
  try {
    await app.init();
    const db = app.get(Database);
    const migrations = await db.$queryRaw`
      SELECT migration_name,
             finished_at IS NOT NULL AS finished,
             rolled_back_at IS NOT NULL AS rolled_back
      FROM _prisma_migrations
      ORDER BY started_at, migration_name
    `;
    assert.deepEqual(
      migrations,
      expectedMigrations.map((migration_name) => ({
        migration_name,
        finished: true,
        rolled_back: false,
      })),
    );

    const status = 'active';
    const tenant = {
      legalName: 'Test',
      timezone: 'Africa/Casablanca',
      defaultLocale: 'fr-MA',
      status,
    };
    const a = await db.tenant.create({ data: { ...tenant, slug: 'test-a' } });
    const b = await db.tenant.create({ data: { ...tenant, slug: 'test-b' } });
    const alice = await db.user.create({
      data: { emailNormalized: 'alice@example.invalid', status },
    });
    const bob = await db.user.create({
      data: { emailNormalized: 'bob@example.invalid', status },
    });
    assert.ok(a.createdAt instanceof Date);
    assert.match(a.id, /^[0-9a-f-]{36}$/);

    const owner = { tenantId: a.id, userId: alice.id, status, role: 'owner' };
    await db.tenantMembership.create({ data: owner });
    await assert.rejects(db.tenantMembership.create({ data: owner }), {
      code: 'P2002',
    });
    const employee = {
      tenantId: b.id,
      userId: bob.id,
      invitedById: alice.id,
      status,
      role: 'employee',
    };
    await assert.rejects(db.tenantMembership.create({ data: employee }), {
      code: 'P2003',
    });
    await db.tenantMembership.create({ data: { ...owner, tenantId: b.id } });
    const membership = await db.tenantMembership.create({
      data: employee,
      include: { invitedBy: true },
    });
    assert.equal(membership.invitedBy?.tenantId, b.id);

    const location = {
      tenantId: a.id,
      name: 'Site de test',
      timezone: a.timezone,
      status,
    };
    const site = await db.location.create({ data: location });
    assert.equal(
      await db.location.findUnique({
        where: { tenantId_id: { tenantId: b.id, id: site.id } },
      }),
      null,
    );
    await assert.rejects(
      db.location.create({ data: { ...location, tenantId: randomUUID() } }),
      { code: 'P2003' },
    );
  } finally {
    await app.close();
  }
});
