import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../dist/app.js';
import { hashPassword } from '../dist/auth/credentials.js';
import { readApiConfig } from '../dist/config.js';
import { commercialToday } from '../dist/platform/commercial-period.js';
import { Database } from '../dist/database.js';
import { isolatedDatabase } from './support/isolated-database.mjs';

test(
  'commerce plateforme, intégrité financière et mise à niveau sans changement d’accès',
  { timeout: 120_000 },
  async (t) => {
    const owner = {
      email: 'owner-commerce@example.invalid',
      password: 'mot de passe commerçant recette',
    };
    const admin = {
      email: 'admin-commerce@example.invalid',
      password: 'mot de passe Tech Admin recette',
    };
    const [tenantId, otherId, ownerId, adminId] = Array.from(
      { length: 4 },
      () => randomUUID(),
    );
    const url = await isolatedDatabase(
      t,
      async (db) => {
        await db.tenant.createMany({
          data: [
            {
              id: tenantId,
              legalName: 'Entreprise historique de recette',
              slug: 'historique-commerce',
              status: 'active',
              timezone: 'Africa/Casablanca',
              defaultLocale: 'fr-MA',
            },
            {
              id: otherId,
              legalName: 'Entreprise inactive de recette',
              slug: 'inactive-commerce',
              status: 'inactive',
              timezone: 'Africa/Casablanca',
              defaultLocale: 'fr-MA',
            },
          ],
        });
        await db.user.createMany({
          data: await Promise.all(
            [
              [owner, ownerId],
              [admin, adminId],
            ].map(async ([identity, id]) => ({
              id,
              emailNormalized: identity.email,
              emailVerifiedAt: new Date(),
              status: 'active',
              passwordHash: await hashPassword(identity.password),
            })),
          ),
        });
        await db.tenantMembership.create({
          data: { tenantId, userId: ownerId, role: 'owner', status: 'active' },
        });
        await db.platformAdmin.create({ data: { userId: adminId } });
      },
      '20261127000000_platform_commercial',
    );
    const config = readApiConfig({});
    const app = await createApp(config, url, { platformLocal: true });
    try {
      await app.listen(0, '127.0.0.1');
      const origin = await app.getUrl();
      const db = app.get(Database);
      async function request(path, { body, cookie, headers } = {}) {
        const response = await globalThis.fetch(`${origin}/v1/${path}`, {
          method: body === undefined ? 'GET' : 'POST',
          headers: {
            ...(body === undefined
              ? {}
              : {
                  Origin: config.webOrigin,
                  'Content-Type': 'application/json',
                }),
            ...(cookie ? { Cookie: cookie } : {}),
            ...headers,
          },
          body: JSON.stringify(body),
        });
        return {
          status: response.status,
          cookie: response.headers.get('set-cookie')?.split(';')[0],
          data: response.status === 204 ? undefined : await response.json(),
          cache: response.headers.get('cache-control'),
        };
      }
      const adminLogin = await request('auth/login', { body: admin });
      const ownerLogin = await request('auth/login', { body: owner });
      assert.equal(adminLogin.status, 204);
      assert.equal(ownerLogin.status, 204);
      const get = (path) =>
        request(`platform/${path}`, { cookie: adminLogin.cookie });
      const post = (path, body) =>
        request(`platform/${path}`, { cookie: adminLogin.cookie, body });
      async function created(promise) {
        const result = await promise;
        assert.equal(result.status, 201);
        assert.equal(result.cache, 'no-store');
        assert.match(result.data.id, /^[0-9a-f-]{36}$/);
        return result.data.id;
      }
      const tenant = `tenants/${tenantId}`;
      const other = `tenants/${otherId}`;
      const subscriptions = `${tenant}/subscriptions`;

      assert.equal((await request(`platform/${subscriptions}`)).status, 401);
      assert.equal(
        (
          await request(`platform/${tenant}/status`, {
            cookie: ownerLogin.cookie,
            body: { operation: 'suspend', reason: 'Recette' },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await request(`platform/${other}/subscriptions`, {
            cookie: ownerLogin.cookie,
            headers: { 'X-Role': 'platform_admin' },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await request(`platform/${tenant}/status`, {
            cookie: adminLogin.cookie,
            body: { operation: 'suspend', reason: 'Recette' },
            headers: { Origin: 'https://example.invalid' },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await request(`platform/${tenant}/status`, {
            cookie: adminLogin.cookie,
            body: {},
            headers: { 'Content-Type': 'text/plain' },
          })
        ).status,
        400,
      );
      const ownerSession = () =>
        request('auth/me', { cookie: ownerLogin.cookie });
      assert.equal(
        (await ownerSession()).data.memberships[0].tenantId,
        tenantId,
      );
      assert.equal((await get(tenant)).data.status, 'active');
      assert.deepEqual((await get('plans')).data.items, []);
      assert.deepEqual((await get(subscriptions)).data.items, []);

      await created(post(`${other}/status`, { operation: 'activate' }));
      assert.equal(
        (await post(`${tenant}/status`, { operation: 'suspend' })).status,
        400,
      );
      await created(
        post(`${tenant}/status`, {
          operation: 'suspend',
          reason: 'Motif de recette',
        }),
      );
      assert.deepEqual((await ownerSession()).data.memberships, []);
      await created(post(`${tenant}/status`, { operation: 'reactivate' }));
      assert.equal(
        (await ownerSession()).data.memberships[0].tenantId,
        tenantId,
      );
      const history = await get(`${tenant}/status-history?limit=1`);
      assert.equal(history.data.items.length, 1);
      assert.equal(history.data.nextOffset, 1);
      assert.equal(
        (await get(`${tenant}/status-history?limit=1&limit=2`)).status,
        400,
      );

      const plan = {
        code: 'fixture',
        name: 'Plan de recette',
        description: 'Plan isolé',
        annualPriceMinor: 10000,
        currency: 'MAD',
      };
      const planId = await created(post('plans', plan));
      assert.equal((await post('plans', plan)).status, 409);
      const input = { key: randomUUID(), planId, startsOn: '2020-02-29' };
      assert.equal(
        (await post(subscriptions, { ...input, tenant_id: otherId })).status,
        400,
      );
      const [subscriptionId, replayId] = await Promise.all([
        created(post(subscriptions, input)),
        created(post(subscriptions, input)),
      ]);
      assert.equal(subscriptionId, replayId);
      assert.equal(
        (await post(subscriptions, { ...input, key: randomUUID() })).status,
        409,
      );
      const subscription = `${subscriptions}/${subscriptionId}`;
      const payments = `${subscription}/payments`;
      assert.equal((await get(subscription)).data.endsOn, '2021-02-28');
      assert.equal((await get(subscription)).data.status, 'expired');
      assert.equal((await get(tenant)).data.status, 'active');
      assert.equal(
        (await ownerSession()).data.memberships[0].tenantId,
        tenantId,
      );
      assert.equal(
        (await get(`${other}/subscriptions/${subscriptionId}`)).status,
        404,
      );
      const { name, description, currency } = plan;
      await created(
        post(`plans/${planId}/update`, {
          name,
          description,
          currency,
          annualPriceMinor: 12000,
        }),
      );
      assert.equal((await get(subscription)).data.amountMinor, 10000);

      const receipt = {
        key: randomUUID(),
        amountMinor: 4000,
        currency: 'MAD',
        method: 'bank_transfer',
        externalReference: 'REFERENCE-RECETTE',
        note: 'NOTE-PRIVEE-RECETTE',
        paidOn: '2020-03-01',
      };
      assert.equal(
        (
          await request(`platform/${payments}`, {
            cookie: ownerLogin.cookie,
            body: receipt,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await post(
            `${other}/subscriptions/${subscriptionId}/payments`,
            receipt,
          )
        ).status,
        404,
      );
      await assert.rejects(
        db.manualPayment.create({
          data: {
            tenantId: otherId,
            subscriptionId,
            currency: 'MAD',
            amountMinor: 1,
            method: 'cash',
            paidOn: new Date('2020-03-01'),
            recordedById: adminId,
          },
        }),
        { code: 'P2003' },
      );
      const [paymentId, paymentReplayId] = await Promise.all([
        created(post(payments, receipt)),
        created(post(payments, receipt)),
      ]);
      assert.equal(paymentId, paymentReplayId);
      assert.equal(
        (await post(payments, { ...receipt, amountMinor: 4001 })).status,
        409,
      );
      assert.equal(
        (await post(payments, { ...receipt, key: randomUUID() })).status,
        409,
      );
      assert.equal((await get(subscription)).data.paymentStatus, 'partial');
      const cash = {
        currency: 'MAD',
        method: 'cash',
        paidOn: '2020-03-02',
        amountMinor: 6000,
      };
      const concurrent = await Promise.all([
        post(payments, { ...cash, key: randomUUID() }),
        post(payments, { ...cash, key: randomUUID() }),
      ]);
      assert.deepEqual(
        concurrent.map(({ status }) => status).sort(),
        [201, 409],
      );
      assert.equal((await get(subscription)).data.paymentStatus, 'paid');
      await created(
        post(`${payments}/${paymentId}/void`, {
          key: randomUUID(),
          reason: 'Correction de recette',
        }),
      );
      assert.equal((await get(subscription)).data.balanceMinor, 4000);
      assert.equal((await get(payments)).data.items.length, 2);

      await assert.rejects(
        db.subscription.create({
          data: {
            tenantId,
            planId,
            amountMinor: 10000,
            currency: 'MAD',
            startsOn: new Date('2020-03-01'),
            endsOn: new Date('2021-03-01'),
            createdById: adminId,
          },
        }),
      );
      const currentId = await created(
        post(subscriptions, {
          key: randomUUID(),
          planId,
          startsOn: commercialToday().toISOString().slice(0, 10),
        }),
      );
      const current = `${subscriptions}/${currentId}`;
      assert.equal((await get(current)).data.status, 'pending_payment');
      await created(
        post(`${current}/payments`, {
          ...cash,
          key: randomUUID(),
          amountMinor: 12000,
        }),
      );
      assert.equal((await get(current)).data.status, 'active');

      const renewal = { key: randomUUID(), planId, startsOn: '2090-05-01' };
      const [renewalId, renewalReplay] = await Promise.all([
        created(post(`${subscription}/renew`, renewal)),
        created(post(`${subscription}/renew`, renewal)),
      ]);
      assert.equal(renewalId, renewalReplay);
      const renewed = `${subscriptions}/${renewalId}`;
      assert.equal((await get(renewed)).data.previousId, subscriptionId);
      assert.equal((await get(renewed)).data.amountMinor, 12000);
      assert.equal(
        (
          await post(`${subscription}/renew`, {
            ...renewal,
            key: randomUUID(),
            startsOn: '2091-05-01',
          })
        ).status,
        409,
      );
      await created(
        post(`${renewed}/payments`, {
          ...cash,
          key: randomUUID(),
          amountMinor: 12000,
        }),
      );
      assert.equal((await get(renewed)).data.status, 'scheduled');
      await created(
        post(`${renewed}/cancel`, {
          key: randomUUID(),
          reason: 'Annulation de recette',
        }),
      );
      const cancelled = await get(renewed);
      assert.equal(cancelled.data.status, 'cancelled');
      assert.equal(cancelled.data.paymentStatus, 'paid');
      await created(post(`plans/${planId}/archive`, {}));
      assert.equal(
        (
          await post(subscriptions, {
            ...input,
            key: randomUUID(),
            startsOn: '2092-05-01',
          })
        ).status,
        409,
      );
      assert.equal((await get(subscriptions)).data.items.length, 3);
      const audit = await get(`${tenant}/audit?limit=50`);
      assert.ok(
        audit.data.items.some(
          (event) =>
            event.action === 'record_payment' &&
            event.result === 'unchanged' &&
            event.actorId === adminId &&
            event.createdAt,
        ),
      );
      assert.doesNotMatch(
        JSON.stringify(audit.data),
        /NOTE-PRIVEE|REFERENCE-RECETTE|mot de passe|fidelite_session/,
      );
      await db.platformAdmin.update({
        where: { userId: adminId },
        data: { revokedAt: new Date() },
      });
      assert.equal((await get(subscriptions)).status, 403);
      assert.equal(
        (await post(payments, { ...receipt, key: randomUUID() })).status,
        403,
      );
    } finally {
      await app.close();
    }
  },
);
