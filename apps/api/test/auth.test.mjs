import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loginInput, registerInput } from '../dist/auth/auth-input.js';
import { sessionCookie } from '../dist/auth/auth-http.js';
import { AuthRate } from '../dist/auth/auth-rate.js';
import { readCookieSecurity } from '../dist/auth/auth-settings.js';
import {
  checkPassword,
  hashPassword,
  newToken,
  digest,
} from '../dist/auth/credentials.js';

test('scrypt utilise un sel distinct et rejette les secrets incorrects ou absents', async () => {
  const password = 'fixture mot de passe';
  const hash = await hashPassword(password);
  assert.ok(hash !== (await hashPassword(password)));
  assert.equal(await checkPassword(password, hash), true);
  assert.equal(await checkPassword('autre mot de passe', hash), false);
  assert.equal(await checkPassword(password, null), false);
  assert.ok(digest(newToken()) !== digest(newToken()));
});

test('validation stricte des identifiants et de l’entreprise', () => {
  const input = {
    email: ' COMMERCE@EXAMPLE.INVALID ',
    password: 'fixture mot de passe',
    legalName: ' Commerce ',
    timezone: 'Africa/Casablanca',
    locale: 'fr-ma',
  };
  const normalized = registerInput(input);
  assert.equal(normalized.email, 'commerce@example.invalid');
  assert.equal(normalized.locale, 'fr-MA');
  assert.equal(normalized.legalName, 'Commerce');
  for (const extra of [
    { tenantId: 'autre' },
    { role: 'manager' },
    { timezone: 'Invalide' },
    { password: 'court' },
  ]) {
    assert.throws(() => registerInput({ ...input, ...extra }), { status: 400 });
  }
  assert.throws(() => loginInput({ email: 'bad', password: 'fixture' }), {
    status: 400,
  });
});

test('limitation par sujet et cookies réservés à HTTPS en production', () => {
  const limits = new AuthRate();
  limits.take('login', 'subject-a', 1);
  assert.throws(() => limits.take('login', 'subject-a', 1), { status: 429 });
  limits.take('login', 'subject-b', 1);
  assert.equal(readCookieSecurity({}), false);
  assert.equal(readCookieSecurity({ NODE_ENV: 'production' }), true);
  assert.throws(() =>
    readCookieSecurity({ NODE_ENV: 'production', AUTH_COOKIE_SECURE: 'false' }),
  );
  assert.match(
    sessionCookie(true, 'fixture'),
    /^__Host-fidelite_session=.*HttpOnly; SameSite=Strict; Secure$/,
  );
  assert.match(
    sessionCookie(false),
    /^fidelite_session=; Max-Age=0; Path=\/; HttpOnly; SameSite=Strict$/,
  );
});

test('la boîte de vérification locale écrit dans un fichier privé et refuse la production', async (t) => {
  const { mkdtemp, readdir, readFile, rm, stat } =
    await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { localVerificationTransport } =
    await import('../dist/auth/local-verification.js');
  const directory = await mkdtemp(join(tmpdir(), 'fidelite-local-mail-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const origin = 'http://127.0.0.1:3404';
  assert.equal(
    await localVerificationTransport({}, origin, directory),
    undefined,
  );
  await assert.rejects(
    localVerificationTransport(
      { AUTH_LOCAL_EMAIL: 'true', NODE_ENV: 'production' },
      origin,
      directory,
    ),
  );
  const transport = await localVerificationTransport(
    { AUTH_LOCAL_EMAIL: 'true' },
    origin,
    directory,
  );
  assert.ok(transport);
  const token = 'x'.repeat(43);
  const expiresAt = new Date(0);
  await transport.sendVerification({
    email: 'test@example.invalid',
    token,
    expiresAt,
  });
  const files = await readdir(directory);
  assert.equal(files.length, 1);
  const file = join(directory, files[0]);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const message = JSON.parse(await readFile(file, 'utf8'));
  const link = new globalThis.URL(message.url);
  assert.equal(link.origin, origin);
  assert.equal(link.pathname, '/verification-email');
  assert.equal(link.search, '');
  assert.ok(link.hash === `#token=${token}`);
});
