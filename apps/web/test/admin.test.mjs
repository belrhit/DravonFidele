import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  adminHref,
  adminId,
  adminOffset,
  civilDate,
  label,
  minorUnits,
  money,
} from '../app/admin/contracts.ts';
import { commandError, postCommand } from '../app/admin/command.ts';

test('les montants MAD sont affichés et saisis au centime sans arrondir la saisie', () => {
  assert.equal(minorUnits(' 0,01 '), 1);
  assert.equal(minorUnits('1234.5'), 123450);
  assert.equal(minorUnits('21474836,47'), 2147483647);
  assert.match(money(0, 'MAD'), /^0,00\sMAD$/);
  assert.match(money(123401, 'MAD'), /^1\s234,01\sMAD$/);
  for (const invalid of ['-1', '0', '0.001', '1e3', '2.000,10', '21474836,48'])
    assert.throws(() => minorUnits(invalid));
  assert.equal(civilDate('2028-02-29'), '29 févr. 2028');
  assert.equal(label('partial'), 'Partiellement réglé');
  assert.equal(label('expired'), 'Expiré');
});

test('la navigation limite les identifiants et offsets passés au backend', () => {
  assert.equal(
    adminId('11111111-1111-4111-8111-111111111111'),
    '11111111-1111-4111-8111-111111111111',
  );
  assert.equal(adminId('../payments'), undefined);
  assert.equal(adminId(['autre', 'tenant']), undefined);
  assert.equal(adminOffset('10000'), 10000);
  assert.equal(adminOffset('10001'), 0);
  assert.equal(adminOffset(['20', '40']), 0);
  assert.equal(
    adminHref({ tenant: 'x', tab: 'audit', offset: 20 }),
    '/admin?tenant=x&tab=audit&offset=20',
  );
});

test('le rejeu de la même mutation conserve la clé, le corps et la protection par cookie', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, ...options });
    if (calls.length === 1) throw new Error('Connexion interrompue');
    return { status: 201 };
  });
  const payload = {
    key: '11111111-1111-4111-8111-111111111111',
    amountMinor: 101,
  };
  const origin = 'http://127.0.0.1:4404';
  const path = 'tenants/tenant/subscriptions/subscription/payments';
  await assert.rejects(postCommand(origin, path, payload), /interrompue/);
  assert.equal(await postCommand(origin, path, payload), 201);
  assert.equal(calls[1].url, `${origin}/v1/platform/${path}`);
  assert.equal(calls[1].body, calls[0].body);
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].credentials, 'include');
  assert.equal(calls[1].redirect, 'error');
  assert.equal(calls[1].headers['Content-Type'], 'application/json');
  assert.match(commandError(409), /Actualisez/);
  assert.equal(commandError(500), undefined);
});
