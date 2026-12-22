import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../dist/app.js';
import { digest, newToken } from '../dist/auth/credentials.js';
import { readApiConfig } from '../dist/config.js';
import { Database } from '../dist/database.js';
import { isolatedDatabase } from './support/isolated-database.mjs';

test(
  'mise à niveau L1, configuration, publication concurrente et isolation des programmes',
  { timeout: 120_000 },
  async (t) => {
    const ids = Object.fromEntries(
      [
        'tenant',
        'other',
        'owner',
        'outsider',
        'employee',
        'admin',
        'site',
        'foreignSite',
      ].map((key) => [key, randomUUID()]),
    );
    const cookies = new Map();
    const databaseUrl = await isolatedDatabase(
      t,
      async (db) => {
        for (const id of [ids.tenant, ids.other]) {
          await db.tenant.create({
            data: {
              id,
              legalName: 'Entreprise de recette',
              slug: id,
              status: 'active',
              timezone: 'Africa/Casablanca',
              defaultLocale: 'fr-MA',
            },
          });
        }
        for (const [key, id] of [
          ['owner', ids.owner],
          ['outsider', ids.outsider],
          ['employee', ids.employee],
          ['admin', ids.admin],
        ]) {
          const token = newToken();
          await db.user.create({
            data: {
              id,
              emailNormalized: `${key}@example.invalid`,
              emailVerifiedAt: new Date(),
              status: 'active',
              sessions: {
                create: {
                  tokenHash: digest(token),
                  expiresAt: new Date(Date.now() + 300_000),
                },
              },
            },
          });
          cookies.set(key, `fidelite_session=${token}`);
        }
        await db.platformAdmin.create({ data: { userId: ids.admin } });
        await db.tenantMembership.createMany({
          data: [
            {
              tenantId: ids.tenant,
              userId: ids.owner,
              role: 'owner',
              status: 'active',
            },
            {
              tenantId: ids.other,
              userId: ids.outsider,
              role: 'owner',
              status: 'active',
            },
            {
              tenantId: ids.tenant,
              userId: ids.employee,
              role: 'employee',
              status: 'active',
            },
          ],
        });
        await db.location.createMany({
          data: [
            {
              id: ids.site,
              tenantId: ids.tenant,
              name: 'Site local',
              timezone: 'Africa/Casablanca',
              status: 'active',
            },
            {
              id: ids.foreignSite,
              tenantId: ids.other,
              name: 'Site étranger',
              timezone: 'Africa/Casablanca',
              status: 'active',
            },
          ],
        });
      },
      '20261130000000_loyalty_programs',
    );
    const config = readApiConfig({});
    const app = await createApp(config, databaseUrl, { platformLocal: true });
    t.after(() => app.close());
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const db = app.get(Database);
    async function request(
      path,
      { tenant = ids.tenant, actor = 'owner', body, status = 200 } = {},
    ) {
      const response = await globalThis.fetch(
        `${origin}/v1/tenants/${tenant}/loyalty/${path}`,
        {
          method: body === undefined ? 'GET' : 'POST',
          headers: {
            ...(cookies.has(actor) && { Cookie: cookies.get(actor) }),
            ...(body !== undefined && {
              Origin: config.webOrigin,
              'Content-Type': 'application/json',
            }),
          },
          body: JSON.stringify(body),
        },
      );
      const data = await response.json();
      if (status !== null)
        assert.equal(response.status, status, JSON.stringify(data));
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return { code: response.status, data };
    }
    const payload = {
      engine: 'STAMPS',
      locationIds: [ids.site],
      configuration: {
        name: 'Café',
        rewards: [{ name: 'Café offert', type: 'ITEM', cost: 5 }],
      },
    };

    await t.test(
      'authentification, rôle, sélection de tenant et associations',
      async () => {
        await request('programs', { actor: 'anonymous', status: 401 });
        await request('programs', { actor: 'admin', status: 403 });
        await request('programs', { tenant: ids.other, status: 403 });
        assert.deepEqual(
          (await request('locations')).data.map(({ id }) => id),
          [ids.site],
        );
        await request('programs', {
          status: 400,
          body: { ...payload, tenantId: ids.other },
        });
        await request('programs', {
          status: 400,
          body: { ...payload, locationIds: [ids.foreignSite] },
        });
        assert.deepEqual((await request('programs')).data, []);
      },
    );

    await t.test(
      'configuration incomplète, refus de publication atomique et programme à points',
      async () => {
        const { data: point } = await request('programs', {
          status: 201,
          body: {
            ...payload,
            engine: 'POINTS',
            configuration: { name: 'Points' },
          },
        });
        const path = `programs/${point.id}/versions/${point.draft.id}`;
        const revision = { revision: point.draft.revision };
        await request(`${path}/validate`, { body: revision, status: 400 });
        await request(`${path}/publish`, { body: revision, status: 400 });
        const { data: after } = await request(`programs/${point.id}`);
        assert.deepEqual(after.versions, []);
        assert.deepEqual(after.draft, point.draft);
        assert.equal(
          await db.platformAuditEvent.count({
            where: {
              tenantId: ids.tenant,
              resourceId: point.draft.id,
              action: 'publish_loyalty_version',
            },
          }),
          0,
        );
        const { data: completed } = await request(`${path}/edit`, {
          body: {
            ...revision,
            locationIds: [ids.site],
            configuration: {
              name: 'Points',
              earning: { mode: 'PROPORTIONAL', units: 2, amountMinor: 100 },
            },
          },
        });
        await request(`${path}/validate`, {
          body: { revision: completed.revision },
        });
        await request(`${path}/publish`, {
          body: { revision: completed.revision },
        });
      },
    );

    await t.test(
      'versions immuables, audit et un seul résultat par publication ou dérivation concurrente',
      async () => {
        const { data: program } = await request('programs', {
          status: 201,
          body: payload,
        });
        const url = `programs/${program.id}`;
        const path = `${url}/versions/${program.draft.id}`;
        assert.deepEqual(program.draft.configuration.expiration, {
          mode: 'NONE',
        });
        const edit = {
          revision: program.draft.revision,
          locationIds: [ids.site],
          configuration: { ...payload.configuration, earning: { units: 2 } },
        };
        await request(url, {
          actor: 'outsider',
          tenant: ids.other,
          status: 404,
        });
        await request(`${path}/edit`, {
          actor: 'outsider',
          tenant: ids.other,
          body: edit,
          status: 404,
        });
        await request(`${path}/edit`, {
          body: { ...edit, locationIds: [ids.foreignSite] },
          status: 400,
        });
        await assert.rejects(
          db.loyaltyVersionLocation.create({
            data: {
              tenantId: ids.tenant,
              locationId: ids.foreignSite,
              versionId: program.draft.id,
            },
          }),
          { code: 'P2003' },
        );
        const { data: draft } = await request(`${path}/edit`, { body: edit });
        assert.equal(draft.configuration.earning.units, 2);
        await request(`${path}/edit`, { body: edit, status: 409 });
        const publishing = { revision: draft.revision };
        await request(`${path}/publish`, {
          actor: 'employee',
          body: publishing,
          status: 403,
        });
        const results = await Promise.all(
          [1, 2].map(() =>
            request(`${path}/publish`, { body: publishing, status: null }),
          ),
        );
        assert.deepEqual(results.map(({ code }) => code).sort(), [200, 409]);
        const { data: first } = await request(path);
        assert.equal(first.number, 1);
        assert.ok(Number.isFinite(Date.parse(first.publishedAt)));
        assert.equal(first.publisherId, ids.owner);
        assert.equal(
          await db.platformAuditEvent.count({
            where: {
              tenantId: ids.tenant,
              actorId: ids.owner,
              resourceId: first.id,
              action: 'publish_loyalty_version',
            },
          }),
          1,
        );
        await request(`${path}/edit`, {
          body: { ...edit, ...publishing },
          status: 409,
        });
        await assert.rejects(
          db.$executeRaw`UPDATE loyalty_versions SET configuration = '{}' WHERE id = ${first.id}::uuid`,
        );
        await assert.rejects(
          db.$executeRaw`DELETE FROM loyalty_versions WHERE id = ${first.id}::uuid`,
        );
        await assert.rejects(
          db.$executeRaw`DELETE FROM loyalty_version_locations WHERE version_id = ${first.id}::uuid`,
        );
        const copies = await Promise.all(
          [1, 2].map(() =>
            request(`${path}/derive`, { body: {}, status: null }),
          ),
        );
        assert.deepEqual(copies.map(({ code }) => code).sort(), [201, 409]);
        const second = copies.find(({ code }) => code === 201).data;
        assert.equal(second.number, 2);
        assert.deepEqual(second.configuration, first.configuration);
        const nextPath = `${url}/versions/${second.id}`;
        const reward = { ...payload.configuration.rewards[0], cost: 8 };
        const { data: changed } = await request(`${nextPath}/edit`, {
          body: {
            revision: second.revision,
            locationIds: [ids.site],
            configuration: { ...second.configuration, rewards: [reward] },
          },
        });
        await request(`${nextPath}/publish`, {
          body: { revision: changed.revision },
        });
        assert.deepEqual((await request(path)).data, first);
        assert.equal((await request(`${path}/rewards`)).data[0].cost, 5);
        assert.equal((await request(`${nextPath}/rewards`)).data[0].cost, 8);
        assert.deepEqual(
          (await request(`${url}/versions`)).data.map(({ number }) => number),
          [2, 1],
        );
      },
    );
  },
);
