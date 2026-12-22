import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../dist/app.js';
import { readApiConfig } from '../dist/config.js';
import { Database } from '../dist/database.js';
import { digest } from '../dist/auth/credentials.js';
import { isolatedDatabase } from './support/isolated-database.mjs';

test('contrat HTTP d’authentification et isolation PostgreSQL', async (t) => {
  const url = await isolatedDatabase(t);
  const config = readApiConfig({});
  const delivered = new Map();
  const app = await createApp(config, url, {
    transport: {
      sendVerification: async ({ email, token }) => {
        delivered.set(email, token);
      },
    },
  });

  try {
    await app.listen(0, '127.0.0.1');
    const db = app.get(Database);
    const base = `${await app.getUrl()}/v1/auth`;
    const origin = config.webOrigin;
    function get(path, cookie) {
      return globalThis.fetch(`${base}/${path}`, {
        headers: cookie ? { Cookie: cookie } : {},
      });
    }
    function post(path, body, cookie, requestOrigin = origin) {
      return globalThis.fetch(`${base}/${path}`, {
        method: 'POST',
        headers: {
          ...(requestOrigin ? { Origin: requestOrigin } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    }
    async function empty(response, status) {
      assert.equal(response.status, status);
      assert.equal(await response.text(), '');
    }
    async function login(input, prior) {
      const response = await post('login', input, prior);
      await empty(response, 204);
      const cookie = response.headers.get('set-cookie');
      assert.ok(cookie?.startsWith('fidelite_session='));
      assert.ok(cookie.includes('HttpOnly; SameSite=Strict'));
      assert.ok(!cookie.includes('; Secure'));
      assert.equal(
        response.headers.get('access-control-allow-credentials'),
        'true',
      );
      return cookie.split(';')[0];
    }
    const identity = {
      email: 'commerce@example.invalid',
      password: 'fixture mot de passe longue',
    };
    const signup = {
      ...identity,
      legalName: 'Commerce A',
      timezone: 'Africa/Casablanca',
      locale: 'fr-MA',
    };
    const other = {
      email: 'autre@example.invalid',
      password: identity.password,
    };

    const preflight = await globalThis.fetch(`${base}/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
    assert.equal(
      preflight.headers.get('access-control-allow-credentials'),
      'true',
    );

    await t.test(
      'inscription atomique, validation et réponse non révélatrice',
      async () => {
        assert.equal(
          (await post('register', signup, undefined, '')).status,
          403,
        );
        assert.equal(
          (await post('register', { ...signup, role: 'owner' })).status,
          400,
        );
        assert.equal(
          (await post('register', { ...signup, tenantId: 'arbitraire' }))
            .status,
          400,
        );
        const response = await post('register', signup);
        assert.equal(response.status, 202);
        assert.equal(response.headers.get('set-cookie'), null);
        assert.deepEqual(await response.json(), { status: 'accepted' });
        const duplicate = await post('register', {
          ...signup,
          email: ' COMMERCE@EXAMPLE.INVALID ',
        });
        assert.equal(duplicate.status, 202);
        assert.deepEqual(await duplicate.json(), { status: 'accepted' });
        const user = await db.user.findUniqueOrThrow({
          where: { emailNormalized: identity.email },
        });
        const membership = await db.tenantMembership.findFirstOrThrow({
          where: { userId: user.id },
          include: { tenant: true },
        });
        assert.equal(membership.role, 'owner');
        assert.equal(membership.tenant.legalName, signup.legalName);
        assert.ok(user.passwordHash && user.passwordHash !== signup.password);
        assert.equal(await db.tenant.count(), 1);
        assert.ok(delivered.has(identity.email));
        const token = await db.emailVerificationToken.findFirstOrThrow({
          where: { userId: user.id },
        });
        assert.ok(token.tokenHash === digest(delivered.get(identity.email)));
        const malformed = await globalThis.fetch(`${base}/register`, {
          method: 'POST',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body: '{"password": secret-fixture',
        });
        assert.equal(malformed.status, 400);
        assert.ok(!(await malformed.text()).includes('secret-fixture'));

        await db.$executeRaw`ALTER TABLE tenant_memberships ADD CONSTRAINT test_reject_insert CHECK (false) NOT VALID`;
        try {
          const failed = await post('register', {
            ...signup,
            ...other,
            legalName: 'Création annulée',
          });
          assert.equal(failed.status, 500);
          assert.deepEqual(await failed.json(), {
            statusCode: 500,
            message: 'Erreur interne.',
          });
          assert.equal(await db.tenant.count(), 1);
          assert.equal(await db.user.count(), 1);
          assert.equal(await db.tenantMembership.count(), 1);
          assert.equal(await db.emailVerificationToken.count(), 1);
        } finally {
          await db.$executeRaw`ALTER TABLE tenant_memberships DROP CONSTRAINT test_reject_insert`;
        }
      },
    );

    await t.test(
      'sessions, vérification unique et isolation des comptes',
      async () => {
        const wrong = await post('login', {
          ...identity,
          password: 'incorrect',
        });
        const unknown = await post('login', {
          ...identity,
          email: 'inconnu@example.invalid',
        });
        assert.equal(wrong.status, 401);
        assert.equal(unknown.status, 401);
        assert.deepEqual(await wrong.json(), await unknown.json());
        const cookie = await login(identity);
        const tokenHash = digest(cookie.slice(cookie.indexOf('=') + 1));
        assert.equal(await db.authSession.count({ where: { tokenHash } }), 1);
        const beforeVerification = await get('me', cookie);
        assert.equal(beforeVerification.status, 200);
        const before = await beforeVerification.json();
        assert.deepEqual(Object.keys(before).sort(), [
          'expiresAt',
          'memberships',
          'user',
        ]);
        assert.deepEqual(before.user, {
          id: before.user.id,
          email: identity.email,
          emailVerified: false,
        });
        assert.deepEqual(before.memberships, []);

        const token = delivered.get(identity.email);
        assert.ok(token);
        const [first, second] = await Promise.all([
          post('verify-email', { token }),
          post('verify-email', { token }),
        ]);
        assert.deepEqual([first.status, second.status].sort(), [204, 400]);
        const after = await get('me', cookie);
        assert.equal(after.status, 200);
        const verified = await after.json();
        assert.equal(verified.user.emailVerified, true);
        assert.deepEqual(
          verified.memberships.map(({ role, legalName }) => ({
            role,
            legalName,
          })),
          [{ role: 'owner', legalName: signup.legalName }],
        );

        assert.equal(
          (
            await post('register', {
              ...signup,
              ...other,
              legalName: 'Commerce B',
            })
          ).status,
          202,
        );
        const otherToken = delivered.get(other.email);
        assert.ok(otherToken);
        await db.emailVerificationToken.update({
          where: { tokenHash: digest(otherToken) },
          data: { expiresAt: new Date(Date.now() - 60_000) },
        });
        assert.equal(
          (await post('verify-email', { token: otherToken })).status,
          400,
        );
        assert.equal(
          await db.user.count({
            where: { emailNormalized: other.email, emailVerifiedAt: null },
          }),
          1,
        );
        const foreign = await db.tenant.findFirstOrThrow({
          where: { legalName: 'Commerce B' },
        });
        assert.ok(
          verified.memberships.every(({ tenantId }) => tenantId !== foreign.id),
        );
        assert.equal(
          (await get(`me?tenantId=${foreign.id}`, cookie)).status,
          400,
        );

        const rotated = await login(identity, cookie);
        assert.ok(rotated !== cookie);
        assert.equal((await get('me', cookie)).status, 401);
        await db.authSession.update({
          where: { tokenHash: digest(rotated.slice(rotated.indexOf('=') + 1)) },
          data: { expiresAt: new Date(Date.now() - 60_000) },
        });
        assert.equal((await get('me', rotated)).status, 401);
        const active = await login(identity);
        assert.equal(
          (await post('logout', {}, active, 'https://example.invalid')).status,
          403,
        );
        assert.equal((await get('me', active)).status, 200);
        const logout = await post('logout', {}, active);
        await empty(logout, 204);
        assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
        assert.equal((await get('me', active)).status, 401);
      },
    );
  } finally {
    await app.close();
  }
});
