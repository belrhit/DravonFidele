import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newToken } from '../dist/auth/credentials.js';
import {
  consumerCookie,
  consumerEmail,
  linkConfirmation,
  linkRequest,
  writeConsumerCookie,
} from '../dist/consumer/consumer-input.js';

test('normalisation sans suppression des alias et consentement facultatif limité à l’adhésion', () => {
  assert.equal(
    consumerEmail(' ALICE+Club@Example.Invalid '),
    'alice+club@example.invalid',
  );
  assert.throws(() => consumerEmail('alice..club@example.invalid'));
  assert.deepEqual(linkRequest({ email: 'A@example.invalid' }, true), {
    email: 'a@example.invalid',
    marketing: false,
  });
  assert.throws(() =>
    linkRequest({ email: 'a@example.invalid', marketing: true }, false),
  );
  assert.throws(() =>
    linkRequest({ email: 'a@example.invalid', tenantId: 'forgé' }, true),
  );
});

test('la confirmation refuse les champs injectés et les cookies commerçants sont isolés', () => {
  const token = newToken();
  assert.equal(linkConfirmation({ token }), token);
  assert.throws(() => linkConfirmation({ token, versionId: 'forgé' }));
  assert.throws(() => linkConfirmation({ token: 'court' }));
  const header = writeConsumerCookie(true, 28800, token);
  assert.match(
    header,
    /^__Host-fidelite_consumer=.*; HttpOnly; SameSite=Strict; Secure$/,
  );
  const cookie = header.split(';')[0];
  assert.equal(consumerCookie({ headers: { cookie } }, true), token);
  assert.equal(
    consumerCookie({ headers: { cookie: `fidelite_session=${token}` } }, false),
    undefined,
  );
  assert.equal(
    consumerCookie({ headers: { cookie: `${cookie}; ${cookie}` } }, true),
    undefined,
  );
});
