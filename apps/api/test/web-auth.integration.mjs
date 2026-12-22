import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { withTestWeb } from '../../web/test/support/web-fixture.mjs';
import { createApp } from '../dist/app.js';
import { readApiConfig } from '../dist/config.js';
import { Database } from '../dist/database.js';
import { digest } from '../dist/auth/credentials.js';
import { changeLocalAdmin } from '../dist/platform/provision.js';
import { isolatedDatabase } from './support/isolated-database.mjs';

test(
  'parcours Web et API réelles avec contrôle de session côté Next',
  { timeout: 120_000 },
  async (t) => {
    const dbUrl = await isolatedDatabase(t);
    const config = readApiConfig({});
    let delivered;
    const transport = {
      sendVerification: async ({ token }) => {
        delivered = token;
      },
    };
    const app = await createApp(config, dbUrl, {
      transport,
      platformLocal: true,
    });
    let closed = false;
    try {
      await app.listen(0, '127.0.0.1');
      const api = await app.getUrl();
      const port = new globalThis.URL(api).port;
      const db = app.get(Database);
      await withTestWeb(t, { API_PORT: port }, async (web) => {
        async function post(path, body, cookie, group = 'auth') {
          return globalThis.fetch(`${api}/v1/${group}/${path}`, {
            method: 'POST',
            headers: {
              Origin: config.webOrigin,
              'Content-Type': 'application/json',
              ...(cookie ? { Cookie: cookie } : {}),
            },
            body: JSON.stringify(body),
          });
        }
        function visit(path, cookie, headers = {}) {
          return globalThis.fetch(`${web}${path}`, {
            redirect: 'manual',
            headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}) },
          });
        }
        const dashboard = (cookie) => visit('/dashboard', cookie);
        async function redirected(cookie, location) {
          const response = await dashboard(cookie);
          assert.equal(response.status, 307);
          assert.equal(response.headers.get('location'), location);
          await response.arrayBuffer();
        }
        const identity = {
          email: 'web@example.invalid',
          password: 'mot de passe test complet',
        };
        async function login(credentials = identity) {
          const response = await post('login', credentials);
          assert.equal(response.status, 204);
          const cookie = response.headers.get('set-cookie')?.split(';')[0];
          assert.ok(cookie?.startsWith('fidelite_session='));
          return cookie;
        }

        await redirected(undefined, '/connexion?session=required');
        const anonymousAdmin = await visit('/admin');
        assert.equal(anonymousAdmin.status, 307);
        assert.equal(
          anonymousAdmin.headers.get('location'),
          '/connexion?session=required',
        );
        const signup = {
          ...identity,
          timezone: 'Africa/Casablanca',
          locale: 'fr-MA',
          legalName: 'Commerce Recette Web',
        };
        const invalid = await post('register', {
          ...signup,
          password: 'court',
        });
        assert.equal(invalid.status, 400);
        assert.equal((await post('register', signup)).status, 202);
        assert.equal(
          (await post('login', { ...identity, password: 'incorrect' })).status,
          401,
        );
        const cookie = await login();
        await redirected(cookie, '/verification-email');

        assert.ok(delivered);
        assert.equal(
          (await post('verify-email', { token: delivered })).status,
          204,
        );
        const response = await dashboard(cookie);
        assert.equal(response.status, 200);
        const html = await response.text();
        assert.match(html, /Commerce Recette Web/);
        assert.match(html, /web@example\.invalid/);
        assert.ok(
          !html.includes(delivered) &&
            !html.includes(cookie.split('=')[1]) &&
            !html.includes(identity.password),
        );

        const account = await db.user.findUniqueOrThrow({
          where: { emailNormalized: identity.email },
          select: { id: true },
        });
        await db.tenantMembership.updateMany({
          where: { userId: account.id },
          data: { status: 'inactive' },
        });
        const noMembership = await (await dashboard(cookie)).text();
        assert.match(noMembership, /Accès commerçant indisponible/);
        assert.ok(!noMembership.includes(signup.legalName));
        await db.tenantMembership.updateMany({
          where: { userId: account.id },
          data: { status: 'active' },
        });

        const merchantAdmin = await visit(
          '/admin?role=platform_admin',
          cookie,
          {
            'X-Role': 'platform_admin',
          },
        );
        assert.equal(merchantAdmin.status, 404);
        assert.doesNotMatch(
          await merchantAdmin.text(),
          /Administrateur plateforme actif/,
        );

        const admin = {
          email: 'tech-admin-web@example.invalid',
          password: 'mot de passe Tech Admin de recette',
        };
        assert.equal(
          await changeLocalAdmin(db, 'provision', admin, 501, transport),
          'provisioned',
        );
        assert.equal(
          (await post('verify-email', { token: delivered })).status,
          204,
        );
        const adminCookie = await login(admin);
        await redirected(adminCookie, '/admin');
        const adminPage = await visit('/admin', adminCookie);
        assert.equal(adminPage.status, 200);
        const adminHtml = await adminPage.text();
        assert.match(adminHtml, /tech-admin-web@example\.invalid/);
        assert.match(adminHtml, /Administrateur plateforme actif/);
        assert.match(adminHtml, /Se déconnecter/);
        assert.ok(!adminHtml.includes(adminCookie.split('=')[1]));

        assert.match(adminHtml, /Entreprises récentes/);
        assert.match(adminHtml, /Commerce Recette Web/);
        assert.match(adminHtml, /Aucune offre à afficher/);

        async function platformWrite(path, body) {
          const response = await post(path, body, adminCookie, 'platform');
          assert.equal(response.status, 201);
          return (await response.json()).id;
        }
        const membership = await db.tenantMembership.findFirstOrThrow({
          where: { userId: account.id },
          select: { tenantId: true },
        });
        const tenantId = membership.tenantId;
        const planId = await platformWrite('plans', {
          code: 'recette-web',
          name: 'Offre Web de recette',
          description: 'Contrat annuel',
          annualPriceMinor: 10234,
          currency: 'MAD',
        });
        const tenantPath = `/admin?tenant=${tenantId}`;
        const subscriptionId = await platformWrite(
          `tenants/${tenantId}/subscriptions`,
          {
            key: randomUUID(),
            planId,
            startsOn: '2020-02-29',
          },
        );
        const subscriptionPath = `tenants/${tenantId}/subscriptions/${subscriptionId}`;
        await platformWrite(`${subscriptionPath}/payments`, {
          key: randomUUID(),
          amountMinor: 2001,
          currency: 'MAD',
          method: 'cash',
          paidOn: '2020-03-01',
        });
        const detail = await visit(
          `${tenantPath}&subscription=${subscriptionId}`,
          adminCookie,
        );
        assert.equal(detail.status, 200);
        const detailHtml = await detail.text();
        assert.match(detailHtml, /Offre Web de recette/);
        assert.match(detailHtml, /Partiellement réglé/);
        assert.match(detailHtml, /82,33\sMAD/);
        assert.match(detailHtml, /Annuler l’abonnement/);
        assert.match(detailHtml, /Annuler le règlement/);
        const journal = await visit(`${tenantPath}&tab=audit`, adminCookie);
        assert.equal(journal.status, 200);
        assert.match(await journal.text(), /Enregistrement de règlement/);
        const deniedDetail = await visit(
          `${tenantPath}&subscription=${subscriptionId}`,
          cookie,
        );
        assert.equal(deniedDetail.status, 404);
        assert.doesNotMatch(
          await deniedDetail.text(),
          /Offre Web de recette|82,33/,
        );

        const platformAccount = await db.user.findUniqueOrThrow({
          where: { emailNormalized: admin.email },
          select: { id: true },
        });
        await db.platformAdmin.update({
          where: { userId: platformAccount.id },
          data: { revokedAt: new Date() },
        });
        const revokedAdmin = await visit('/admin', adminCookie);
        assert.equal(revokedAdmin.status, 404);
        assert.ok(!(await revokedAdmin.text()).includes(admin.email));
        assert.equal((await post('logout', {}, adminCookie)).status, 204);
        const loggedOutAdmin = await visit('/admin', adminCookie);
        assert.equal(loggedOutAdmin.status, 307);
        assert.equal(
          loggedOutAdmin.headers.get('location'),
          '/connexion?session=required',
        );

        const expired = await login();
        await db.authSession.update({
          where: { tokenHash: digest(expired.split('=')[1]) },
          data: { expiresAt: new Date(0) },
        });
        await redirected(expired, '/connexion?session=required');
        assert.equal((await post('logout', {}, cookie)).status, 204);
        await redirected(cookie, '/connexion?session=required');

        const alive = await login();
        await app.close();
        closed = true;
        const failure = await dashboard(alive);
        assert.equal(failure.status, 200);
        const unavailable = await failure.text();
        assert.match(unavailable, /Session indisponible/);
        assert.ok(!unavailable.includes(identity.email));
      });
    } finally {
      if (!closed) await app.close();
    }
  },
);
