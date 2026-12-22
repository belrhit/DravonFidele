import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers';
import { createApp } from '../dist/app.js';
import { digest, newToken } from '../dist/auth/credentials.js';
import { readApiConfig } from '../dist/config.js';
import { Database } from '../dist/database.js';
import { commercialToday } from '../dist/platform/commercial-period.js';
import { isolatedDatabase } from './support/isolated-database.mjs';

test(
  'adhésion consommateur, versions historiques et sessions isolées',
  { timeout: 120_000 },
  async (t) => {
    let tenant, owner, program, v1, foreignProgram, foreignVersion;
    const delivered = [];
    const inbox = [];
    const origin = readApiConfig({}).webOrigin;
    const url = await isolatedDatabase(
      t,
      async (db) => {
        owner = await db.user.create({
          data: { emailNormalized: 'owner@example.invalid', status: 'active' },
        });
        const plan = await db.subscriptionPlan.create({
          data: {
            code: 'recette',
            name: 'Recette',
            description: '',
            annualPriceMinor: 1000,
            currency: 'MAD',
          },
        });
        async function seed(slug) {
          const business = await db.tenant.create({
            data: {
              slug,
              legalName: slug,
              status: 'active',
              timezone: 'Africa/Casablanca',
              defaultLocale: 'fr-MA',
            },
          });
          await db.tenantMembership.create({
            data: {
              tenantId: business.id,
              userId: owner.id,
              role: 'owner',
              status: 'active',
            },
          });
          const today = commercialToday();
          const tomorrow = new Date(today.getTime() + 86_400_000);
          const subscription = await db.subscription.create({
            data: {
              tenantId: business.id,
              planId: plan.id,
              amountMinor: 1000,
              currency: 'MAD',
              startsOn: today,
              endsOn: tomorrow,
              createdById: owner.id,
            },
          });
          await db.manualPayment.create({
            data: {
              tenantId: business.id,
              subscriptionId: subscription.id,
              amountMinor: 1000,
              currency: 'MAD',
              paidOn: today,
              method: 'cash',
              recordedById: owner.id,
            },
          });
          const item = await db.loyaltyProgram.create({
            data: { tenantId: business.id, engine: 'STAMPS' },
          });
          const draft = await db.loyaltyVersion.create({
            data: {
              tenantId: business.id,
              programId: item.id,
              number: 1,
              configuration: {
                name: slug,
                rewards: [{ type: 'ITEM', name: 'Café', cost: 5 }],
              },
            },
          });
          const version = await db.loyaltyVersion.update({
            where: { id: draft.id },
            data: { publishedAt: new Date(), publisherId: owner.id },
          });
          return [business, item, version];
        }
        [tenant, program, v1] = await seed('test-adhesion');
        [, foreignProgram, foreignVersion] = await seed('test-autre-tenant');
      },
      '20261130000100_consumer_enrollment',
    );

    const app = await createApp(readApiConfig({}), url, {
      transport: {
        async sendVerification(message) {
          delivered.push(message);
          inbox.shift()?.();
        },
      },
    });
    try {
      await app.listen(0, '127.0.0.1');
      const root = await app.getUrl();
      const db = app.get(Database);
      async function call(path, body, cookie) {
        return globalThis.fetch(`${root}/v1/consumer${path}`, {
          method: body === undefined ? 'GET' : 'POST',
          headers: {
            ...(body !== undefined && {
              Origin: origin,
              'Content-Type': 'application/json',
            }),
            ...(cookie && { Cookie: cookie }),
          },
          body: JSON.stringify(body),
        });
      }
      async function request(path, body) {
        const count = delivered.length;
        const response = await call(path, body);
        assert.equal(response.status, 202);
        assert.deepEqual(await response.json(), { status: 'accepted' });
        if (delivered.length === count) {
          await Promise.race([
            new Promise((resolve) => inbox.push(resolve)),
            new Promise((_, reject) =>
              setTimeout(
                () => reject(new Error('Lien non livré.')),
                2000,
              ).unref(),
            ),
          ]);
        }
        return delivered[count].token;
      }
      const path = `/programs/${program.id}`;
      assert.deepEqual(await (await call(path)).json(), {
        id: program.id,
        name: 'test-adhesion',
        description: '',
        engine: 'STAMPS',
      });
      const alice = 'alice@example.invalid';
      const bob = 'bob@example.invalid';
      const oldLink = await request(`${path}/enroll`, { email: alice });
      const first = await request(`${path}/enroll`, {
        email: ' ALICE@example.invalid ',
        marketing: true,
      });
      assert.equal(await db.consumer.count(), 0);
      assert.equal(
        (await call(`${path}/confirm`, { token: oldLink })).status,
        401,
      );
      assert.equal(
        (await call(`/programs/${foreignProgram.id}/confirm`, { token: first }))
          .status,
        401,
      );
      assert.equal((await call(`${path}/confirm`)).status, 404);
      assert.equal(await db.consumer.count(), 0);
      const race = await Promise.all([
        call(`${path}/confirm`, { token: first }),
        call(`${path}/confirm`, { token: first }),
      ]);
      assert.deepEqual(
        race.map((response) => response.status).sort(),
        [204, 409],
      );
      const cookie = race
        .find((response) => response.status === 204)
        .headers.get('set-cookie')
        .split(';')[0];
      const firstEnrollment = await db.consumerEnrollment.findFirstOrThrow({
        include: { consent: true },
      });
      assert.equal(firstEnrollment.tenantId, tenant.id);
      assert.equal(firstEnrollment.versionId, v1.id);
      assert.ok(firstEnrollment.consent.grantedAt instanceof Date);

      const pending = await request(`${path}/enroll`, { email: bob });
      const v2 = await db.loyaltyVersion.create({
        data: {
          tenantId: tenant.id,
          programId: program.id,
          number: 2,
          configuration: {
            name: 'nouvelle version',
            rewards: [{ name: 'Café', type: 'ITEM', cost: 10 }],
          },
        },
      });
      await db.loyaltyVersion.update({
        where: { id: v2.id },
        data: { publishedAt: new Date(), publisherId: owner.id },
      });
      const second = await call(`${path}/confirm`, { token: pending });
      assert.equal(second.status, 204);
      const secondCookie = second.headers.get('set-cookie').split(';')[0];
      const secondEnrollments = await (
        await call('/enrollments', undefined, secondCookie)
      ).json();
      assert.deepEqual(
        secondEnrollments.map((item) => item.version.id),
        [v2.id],
      );
      assert.equal(
        (
          await call(
            '/enrollments',
            undefined,
            `fidelite_session=${newToken()}`,
          )
        ).status,
        401,
      );
      assert.equal(
        (
          await call(
            `/enrollments?consumerId=${firstEnrollment.consumerId}`,
            undefined,
            secondCookie,
          )
        ).status,
        400,
      );
      const firstEnrollments = await (
        await call('/enrollments', undefined, cookie)
      ).json();
      assert.deepEqual(
        firstEnrollments.map((item) => item.version.id),
        [v1.id],
      );
      assert.deepEqual(
        (await db.loyaltyVersion.findUniqueOrThrow({ where: { id: v1.id } }))
          .configuration,
        v1.configuration,
      );
      await assert.rejects(
        db.consumerEnrollment.update({
          where: { id: firstEnrollment.id },
          data: { versionId: v2.id },
        }),
      );
      await assert.rejects(
        db.consumerEnrollment.create({
          data: {
            consumerId: firstEnrollment.consumerId,
            tenantId: tenant.id,
            programId: program.id,
            versionId: foreignVersion.id,
            joinedAt: new Date(),
          },
        }),
      );

      const returning = await request(`${path}/enroll`, { email: alice });
      assert.equal(
        (await call(`${path}/confirm`, { token: returning })).status,
        204,
      );
      assert.equal(await db.consumerEnrollment.count(), 2);
      const known = await request('/recover', { email: alice });
      const unknown = await call('/recover', {
        email: 'unknown@example.invalid',
      });
      assert.equal(unknown.status, 202);
      assert.deepEqual(await unknown.json(), { status: 'accepted' });
      const recovered = await call(
        '/recover/confirm',
        { token: known },
        cookie,
      );
      assert.equal(recovered.status, 204);
      assert.equal((await call('/session', undefined, cookie)).status, 401);
      const recoveredCookie = recovered.headers.get('set-cookie').split(';')[0];
      assert.deepEqual(
        (
          await (await call('/enrollments', undefined, recoveredCookie)).json()
        ).map((item) => item.version.id),
        [v1.id],
      );
      assert.equal((await call('/logout', {}, recoveredCookie)).status, 204);
      assert.equal(
        (await call('/session', undefined, recoveredCookie)).status,
        401,
      );

      const expired = await request('/recover', { email: bob });
      const past = new Date(Date.now() - 60_000);
      await db.consumerLink.update({
        where: { tokenHash: digest(expired) },
        data: {
          expiresAt: past,
          requestedAt: new Date(past.getTime() - 900_000),
        },
      });
      assert.equal(
        (await call('/recover/confirm', { token: expired })).status,
        410,
      );
      const rawSession = secondCookie.split('=')[1];
      await db.consumerSession.update({
        where: { tokenHash: digest(rawSession) },
        data: {
          expiresAt: past,
          createdAt: new Date(past.getTime() - 900_000),
        },
      });
      assert.equal(
        (await call('/session', undefined, secondCookie)).status,
        401,
      );
      const limited = 'limited@example.invalid';
      for (let index = 0; index < 5; index++)
        assert.equal((await call('/recover', { email: limited })).status, 202);
      assert.equal((await call('/recover', { email: limited })).status, 429);
      assert.equal(await db.consumer.count(), 2);
      const contract = await db.subscription.findFirstOrThrow({
        where: { tenantId: tenant.id },
      });
      const today = commercialToday();
      const dates = (days) => new Date(today.getTime() - days * 86_400_000);
      await db.subscription.update({
        where: { id: contract.id },
        data: { startsOn: dates(40), endsOn: dates(13) },
      });
      assert.equal((await call(path)).status, 200);
      await db.subscription.update({
        where: { id: contract.id },
        data: { endsOn: dates(14) },
      });
      assert.equal((await call(path)).status, 404);
      assert.equal((await call(`/programs/${foreignProgram.id}`)).status, 200);
    } finally {
      await app.close();
    }
  },
);
