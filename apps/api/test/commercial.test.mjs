import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  dateOnly,
  paymentInput,
  planInput,
} from '../dist/platform/commercial-input.js';
import {
  annualEnd,
  commercialToday,
  subscriptionView,
} from '../dist/platform/commercial-period.js';

test('date anniversaire et jour contractuel à Casablanca pendant les changements d’heure', () => {
  assert.equal(
    annualEnd(dateOnly('2028-02-29')).toISOString(),
    '2029-02-28T00:00:00.000Z',
  );
  assert.equal(
    annualEnd(dateOnly('2026-03-21')).toISOString(),
    '2027-03-21T00:00:00.000Z',
  );
  assert.equal(
    commercialToday(new Date('2026-07-01T23:30:00Z')).toISOString(),
    '2026-07-02T00:00:00.000Z',
  );
  assert.throws(() => dateOnly('2026-02-29'), { status: 400 });
});

test('les dates, le règlement et l’annulation produisent des états indépendants', () => {
  const subscription = {
    startsOn: dateOnly('2026-07-01'),
    endsOn: dateOnly('2027-07-01'),
    amountMinor: 100,
    cancelledAt: null,
  };
  const view = (paid, today) =>
    subscriptionView(subscription, paid, dateOnly(today));
  assert.equal(view(0, '2026-06-30').status, 'pending_payment');
  assert.equal(view(100, '2026-06-30').status, 'scheduled');
  assert.equal(view(100, '2026-07-01').status, 'active');
  assert.equal(view(100, '2027-06-30').status, 'active');
  assert.equal(view(100, '2027-07-01').status, 'expired');
  assert.equal(view(40, '2027-07-01').paymentStatus, 'partial');
  assert.equal(view(40, '2027-07-01').balanceMinor, 60);
  assert.equal(
    subscriptionView({ ...subscription, cancelledAt: new Date() }, 100).status,
    'cancelled',
  );
});

test('le contrat financier refuse les montants invalides, les champs forgés et les canaux incomplets', () => {
  const plan = {
    code: 'fixture',
    name: 'Fixture',
    description: 'Recette',
    currency: 'MAD',
    annualPriceMinor: 100,
  };
  assert.equal(planInput(plan, true).annualPriceMinor, 100);
  for (const annualPriceMinor of [0, -1, 1.5, '100', 2_147_483_648])
    assert.throws(() => planInput({ ...plan, annualPriceMinor }, true), {
      status: 400,
    });
  const payment = {
    key: '11111111-1111-4111-8111-111111111111',
    amountMinor: 100,
    currency: 'MAD',
    method: 'cash',
    paidOn: '2026-07-01',
  };
  assert.equal(paymentInput(payment).method, 'cash');
  assert.throws(() => paymentInput({ ...payment, tenantId: payment.key }), {
    status: 400,
  });
  assert.throws(() => paymentInput({ ...payment, method: 'other' }), {
    status: 400,
  });
});
