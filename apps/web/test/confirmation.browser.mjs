import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { test } from 'node:test';
import { URL, URLSearchParams } from 'node:url';
import { withTestWeb } from './support/web-fixture.mjs';

const token = Buffer.alloc(32, 1).toString('base64url');
const programme = '9f396746-98fa-4c54-b345-58909ddb896f';
const hash = '#' + new URLSearchParams({ token, programme });

test(
  'Next en développement confirme un lien uniquement après le clic',
  { timeout: 90_000 },
  async (t) => {
    const { chromium } = await import(
      process.env.PLAYWRIGHT_MODULE ?? 'playwright'
    );
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());

    await withTestWeb(t, { API_PORT: '4405' }, async (origin) => {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const requests = [];
      await page.route(
        'http://127.0.0.1:4405/v1/consumer/**',
        async (route) => {
          const request = route.request();
          requests.push(request);
          await route.fulfill({
            status: 204,
            headers: {
              'access-control-allow-origin': origin,
              'access-control-allow-credentials': 'true',
              'access-control-allow-methods': 'POST',
              'access-control-allow-headers': 'Content-Type',
            },
          });
        },
      );
      const url = origin + '/fidelite/confirmer';
      const button = page.getByRole('button', {
        name: 'Confirmer',
        exact: true,
      });
      const invalid = page.getByText('Lien invalide ou incomplet.');
      const initial = await page.goto(url + hash);
      assert.equal(initial.status(), 200);
      await button.waitFor();
      assert.equal(page.url(), url);
      assert.equal(await page.title(), 'Fidélité');
      assert.equal(requests.length, 0);

      await page.reload();
      await invalid.waitFor();
      const document = await page.locator('html').elementHandle();
      await page.evaluate((fragment) => {
        globalThis.location.hash = fragment;
      }, '#token=court');
      await page.waitForURL(url);
      await invalid.waitFor();
      assert.equal(await button.count(), 0);

      await page.evaluate((fragment) => {
        globalThis.location.hash = fragment;
      }, hash);
      await button.waitFor();
      assert.equal(
        await document.evaluate(
          (element) => element === globalThis.document.documentElement,
        ),
        true,
      );
      assert.equal(page.url(), url);
      assert.equal(requests.length, 0);

      await button.click();
      await page.waitForURL(origin + '/fidelite/compte');
      const posts = requests.filter((request) => request.method() === 'POST');
      assert.equal(posts.length, 1);
      assert.equal(
        new URL(posts[0].url()).pathname,
        '/v1/consumer/programs/' + programme + '/confirm',
      );
      assert.deepEqual(posts[0].postDataJSON(), { token });
      assert.deepEqual(errors, []);
    });
  },
);
