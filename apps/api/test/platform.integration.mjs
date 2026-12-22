import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../dist/app.js';
import { digest, hashPassword } from '../dist/auth/credentials.js';
import { readApiConfig } from '../dist/config.js';
import { Database } from '../dist/database.js';
import { changeLocalAdmin } from '../dist/platform/provision.js';
import { isolatedDatabase } from './support/isolated-database.mjs';

test('le compte plateforme est dédié, audité et séparé des entreprises existantes', async (t) => {
  const owner = {
    email: 'owner-fixture@example.invalid',
    password: 'mot de passe de test maintenu',
  };
  let legacy;
  const url = await isolatedDatabase(
    t,
    async (db) => {
      const user = await db.user.create({
        data: {
          emailNormalized: owner.email,
          status: 'active',
          emailVerifiedAt: new Date(),
          passwordHash: await hashPassword(owner.password),
        },
      });
      const tenant = await db.tenant.create({
        data: {
          legalName: 'Entreprise historique',
          slug: 'historique',
          status: 'active',
          defaultLocale: 'fr-MA',
          timezone: 'Africa/Casablanca',
        },
      });
      await db.tenantMembership.create({
        data: {
          userId: user.id,
          tenantId: tenant.id,
          role: 'owner',
          status: 'active',
        },
      });
      legacy = { userId: user.id, tenantId: tenant.id };
    },
    '20261127000000_platform_commercial',
  );
  const delivered = new Map();
  const transport = {
    async sendVerification({ email, token }) {
      delivered.set(email, token);
    },
  };
  const config = readApiConfig({});
  const app = await createApp(config, url, { platformLocal: true, transport });
  try {
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/v1`;
    const db = app.get(Database);
    function get(path, cookie, headers = {}) {
      return globalThis.fetch(`${base}/${path}`, {
        headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}) },
      });
    }
    function post(path, body, cookie) {
      return globalThis.fetch(`${base}/${path}`, {
        method: 'POST',
        headers: {
          Origin: config.webOrigin,
          'Content-Type': 'application/json',
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: JSON.stringify(body),
      });
    }
    async function login(identity) {
      const response = await post('auth/login', identity);
      assert.equal(response.status, 204);
      const cookie = response.headers.get('set-cookie')?.split(';')[0];
      assert.ok(cookie?.startsWith('fidelite_session='));
      return cookie;
    }

    assert.equal((await get('platform/me')).status, 401);
    assert.equal((await get('platform/tenants')).status, 401);
    const merchantCookie = await login(owner);
    const oldSession = await (await get('auth/me', merchantCookie)).json();
    assert.equal(oldSession.user.id, legacy.userId);
    assert.deepEqual(oldSession.memberships, [
      {
        tenantId: legacy.tenantId,
        role: 'owner',
        legalName: 'Entreprise historique',
      },
    ]);
    assert.equal(
      (await get('platform/me', merchantCookie, { 'X-Role': 'platform_admin' }))
        .status,
      403,
    );
    assert.equal(
      (await get('platform/tenants?role=platform_admin', merchantCookie))
        .status,
      403,
    );
    assert.equal(
      (
        await post(
          'platform/tenants',
          { role: 'platform_admin' },
          merchantCookie,
        )
      ).status,
      404,
    );
    assert.equal(await db.platformAdmin.count(), 0);
    await assert.rejects(
      changeLocalAdmin(db, 'provision', owner, 501, transport),
    );

    const second = { ...owner, email: 'second-fixture@example.invalid' };
    const signup = {
      ...second,
      legalName: 'Deuxième entreprise',
      timezone: 'Africa/Casablanca',
      locale: 'fr-MA',
    };
    assert.equal(
      (await post('auth/register', { ...signup, role: 'platform_admin' }))
        .status,
      400,
    );
    assert.equal(
      (await post('auth/register', { ...signup, tenant_id: legacy.tenantId }))
        .status,
      400,
    );
    assert.equal((await post('auth/register', signup)).status, 202);
    assert.equal(await db.platformAdmin.count(), 0);
    assert.equal(
      (await post('auth/verify-email', { token: delivered.get(second.email) }))
        .status,
      204,
    );
    const secondCookie = await login(second);
    const secondSession = await (await get('auth/me', secondCookie)).json();
    assert.equal(secondSession.memberships.length, 1);
    assert.notEqual(secondSession.memberships[0].tenantId, legacy.tenantId);
    assert.equal(
      (await get(`auth/me?tenantId=${legacy.tenantId}`, secondCookie)).status,
      400,
    );
    const secondTenant = secondSession.memberships[0].tenantId;
    await db.tenant.update({
      where: { id: secondTenant },
      data: { status: 'fixture_inactive' },
    });

    const admin = { ...owner, email: 'admin-fixture@example.invalid' };
    assert.equal(
      await changeLocalAdmin(db, 'provision', admin, 501, transport),
      'provisioned',
    );
    const verification = delivered.get(admin.email);
    assert.ok(verification);
    assert.equal(
      await changeLocalAdmin(
        db,
        'provision',
        { ...admin, password: 'autre mot de passe de test' },
        501,
        transport,
      ),
      'unchanged',
    );
    assert.ok(delivered.get(admin.email) === verification);
    assert.equal(await db.platformAdmin.count(), 1);
    const recoveredBeforeVerification = {
      ...admin,
      password: 'mot de passe récupéré avant confirmation',
    };
    assert.equal(
      await changeLocalAdmin(
        db,
        'recover',
        recoveredBeforeVerification,
        501,
        transport,
      ),
      'recovered',
    );
    const replacementVerification = delivered.get(admin.email);
    assert.ok(
      replacementVerification && replacementVerification !== verification,
    );
    assert.equal((await post('auth/login', admin)).status, 401);
    assert.equal(
      (await post('auth/verify-email', { token: verification })).status,
      400,
    );
    const pendingCookie = await login(recoveredBeforeVerification);
    assert.equal((await get('platform/me', pendingCookie)).status, 403);
    assert.equal(
      (await post('auth/verify-email', { token: replacementVerification }))
        .status,
      204,
    );
    const adminCookie = await login(recoveredBeforeVerification);
    assert.equal(
      (await post('auth/verify-email', { token: replacementVerification }))
        .status,
      400,
    );

    const meResponse = await get('platform/me', adminCookie);
    assert.equal(meResponse.status, 200);
    assert.equal(meResponse.headers.get('cache-control'), 'no-store');
    const me = await meResponse.json();
    assert.deepEqual(me, {
      user: { id: me.user.id, email: admin.email },
      permission: 'platform_admin',
      assurance: 'local_password_verified_email',
    });
    assert.equal(
      await db.tenantMembership.count({ where: { userId: me.user.id } }),
      0,
    );
    assert.equal(
      (
        await get('platform/me', adminCookie, {
          Origin: 'https://example.invalid',
        })
      ).status,
      403,
    );

    const firstResponse = await get('platform/tenants?limit=1', adminCookie);
    assert.equal(firstResponse.status, 200);
    const first = await firstResponse.json();
    assert.equal(first.items.length, 1);
    assert.equal(first.nextOffset, 1);
    const secondPageResponse = await get(
      'platform/tenants?limit=1&offset=1',
      adminCookie,
    );
    assert.equal(secondPageResponse.status, 200);
    const secondPage = await secondPageResponse.json();
    assert.equal(secondPage.nextOffset, null);
    assert.deepEqual(
      new Set([...first.items, ...secondPage.items].map(({ id }) => id)),
      new Set([legacy.tenantId, secondTenant]),
    );
    for (const item of [...first.items, ...secondPage.items]) {
      assert.deepEqual(Object.keys(item).sort(), [
        'createdAt',
        'defaultLocale',
        'id',
        'legalName',
        'slug',
        'status',
        'timezone',
      ]);
    }
    const filtered = await (
      await get('platform/tenants?status=active', adminCookie)
    ).json();
    assert.deepEqual(
      filtered.items.map(({ id }) => id),
      [legacy.tenantId],
    );
    for (const query of [
      'limit=51',
      'limit=1&limit=2',
      'role=owner',
      'tenant_id=test',
    ]) {
      assert.equal(
        (await get(`platform/tenants?${query}`, adminCookie)).status,
        400,
      );
    }
    await db.authSession.update({
      where: { tokenHash: digest(adminCookie.split('=')[1]) },
      data: { expiresAt: new Date(0) },
    });
    assert.equal((await get('platform/tenants', adminCookie)).status, 401);

    const valid = await login(recoveredBeforeVerification);
    await db.platformAdmin.update({
      where: { userId: me.user.id },
      data: { revokedAt: new Date() },
    });
    assert.equal((await get('platform/me', valid)).status, 403);
    await db.platformAdmin.update({
      where: { userId: me.user.id },
      data: { revokedAt: null },
    });
    assert.equal(
      await changeLocalAdmin(
        db,
        'recover',
        { ...admin, password: 'nouveau secret de recette' },
        501,
        transport,
      ),
      'recovered',
    );
    assert.equal((await get('platform/me', valid)).status, 401);
    assert.equal(
      (await post('auth/login', recoveredBeforeVerification)).status,
      401,
    );
    const recovered = await login({
      ...admin,
      password: 'nouveau secret de recette',
    });
    assert.equal((await get('platform/me', recovered)).status, 200);
    assert.equal(
      await db.platformAuditEvent.count({
        where: {
          action: 'provision',
          result: 'success',
          targetId: me.user.id,
          operatorUid: 501,
        },
      }),
      1,
    );
    assert.equal(
      await db.platformAuditEvent.count({
        where: {
          action: 'provision',
          result: 'unchanged',
          targetId: me.user.id,
        },
      }),
      1,
    );
    assert.ok(
      (await db.platformAuditEvent.count({
        where: {
          action: 'list_tenants',
          result: 'success',
          actorId: me.user.id,
        },
      })) >= 3,
    );
    assert.ok(
      (await db.platformAuditEvent.count({
        where: {
          action: 'read_identity',
          result: 'denied',
          actorId: legacy.userId,
        },
      })) >= 1,
    );
  } finally {
    await app.close();
  }
});
