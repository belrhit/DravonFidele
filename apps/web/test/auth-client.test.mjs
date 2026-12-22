import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  authPost,
  readVerificationFragment,
  registrationError,
  requestError,
  sessionDestination,
} from '../app/_auth/client.ts';

test('le formulaire vérifie le nom, le mot de passe et les paramètres régionaux', () => {
  const data = {
    legalName: 'Entreprise de test',
    email: 'test@example.invalid',
    password: 'mot de passe de test',
    locale: 'fr-MA',
    timezone: 'Africa/Casablanca',
  };
  assert.equal(registrationError(data), undefined);
  assert.ok(registrationError({ ...data, legalName: ' ' }));
  assert.ok(registrationError({ ...data, password: 'court' }));
  assert.ok(registrationError({ ...data, password: '😀'.repeat(65) }));
  assert.ok(registrationError({ ...data, timezone: 'timezone-invalide' }));
  assert.ok(registrationError({ ...data, locale: 'invalid_locale' }));
});

test('le fragment est traité en mémoire et la navigation distingue les emails vérifiés', () => {
  assert.equal(readVerificationFragment('').kind, 'pending');
  assert.equal(readVerificationFragment('#token=court').kind, 'invalid');
  const token = 'x'.repeat(43);
  assert.equal(
    readVerificationFragment(`#token=${token}&token=${token}`).kind,
    'invalid',
  );
  assert.equal(readVerificationFragment(`#token=${token}`).kind, 'ready');
  assert.equal(
    sessionDestination({ user: { emailVerified: false } }),
    '/verification-email',
  );
  assert.equal(
    sessionDestination({ user: { emailVerified: true } }),
    '/dashboard',
  );
});

test('les mutations utilisent JSON, des cookies et remontent les pannes réseau', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('réseau de test indisponible');
  });
  await assert.rejects(
    authPost('http://127.0.0.1:4404', 'logout', {}),
    /réseau de test/,
  );
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'http://127.0.0.1:4404/v1/auth/logout');
  assert.equal(options.credentials, 'include');
  assert.equal(options.body, '{}');
  assert.equal(options.headers['Content-Type'], 'application/json');
  assert.equal(options.redirect, 'error');
  assert.match(requestError(429, 'Invalide'), /Trop de tentatives/);
});
