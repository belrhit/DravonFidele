import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withTestWeb } from './support/web-fixture.mjs';

test(
  'Next sert le diagnostic et les formulaires aux champs du contrat API',
  { timeout: 90_000 },
  async (t) =>
    withTestWeb(t, { API_PORT: '4405' }, async (origin) => {
      const response = await globalThis.fetch(origin, {
        signal: t.signal,
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('x-powered-by'), null);
      const html = await response.text();
      assert.match(html, /<html lang="fr"/);
      assert.match(html, /<h1>Diagnostic local<\/h1>/);
      assert.ok(html.includes('href="http://127.0.0.1:4405/v1/health"'));

      for (const [page, required, forbidden] of [
        [
          'inscription',
          ['email', 'password', 'legalName', 'locale', 'timezone'],
          ['role', 'tenantId'],
        ],
        ['connexion', ['email', 'password'], ['role', 'tenantId', 'legalName']],
      ]) {
        const response = await globalThis.fetch(`${origin}/${page}`);
        assert.equal(response.status, 200);
        const content = await response.text();
        assert.match(content, /<form[^>]+method="post"/i);
        for (const name of required)
          assert.ok(content.includes(`name="${name}"`));
        for (const name of forbidden)
          assert.ok(!content.includes(`name="${name}"`));
      }
      const dashboard = await globalThis.fetch(`${origin}/dashboard`, {
        redirect: 'manual',
      });
      assert.equal(dashboard.status, 307);
      assert.equal(
        dashboard.headers.get('location'),
        '/connexion?session=required',
      );
      const verification = await globalThis.fetch(
        `${origin}/verification-email`,
      );
      assert.equal(verification.status, 200);
      assert.match(await verification.text(), /aucun email réel n’est envoyé/i);
    }),
);
