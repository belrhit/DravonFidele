import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  configuration,
  readMaximumInteger,
} from '../dist/loyalty/loyalty-config.js';

test('les tampons et l’expiration ont des valeurs par défaut explicites', () => {
  const config = configuration({ name: 'Tampons' }, 'STAMPS', true);
  assert.deepEqual(config.earning, { units: 1 });
  assert.deepEqual(config.expiration, { mode: 'NONE' });
  assert.deepEqual(configuration(config, 'STAMPS', true), config);
});

test('les trois méthodes à points produisent une configuration entière et canonique', () => {
  for (const earning of [
    { mode: 'FIXED', units: 10 },
    { mode: 'PROPORTIONAL', units: 3, amountMinor: 100 },
    {
      mode: 'TIERS',
      tiers: [
        { minimumMinor: 500, units: 2 },
        { minimumMinor: 0, units: 1 },
      ],
    },
  ]) {
    const config = configuration({ name: 'Points', earning }, 'POINTS', true);
    assert.equal(config.earning.rounding, 'FLOOR');
    assert.deepEqual(configuration(config, 'POINTS', true), config);
    if (earning.mode === 'TIERS') {
      assert.deepEqual(
        config.earning.tiers.map((tier) => tier.minimumMinor),
        [0, 500],
      );
    }
  }
});

test('les paramètres invalides signalent la règle ou le champ concerné', () => {
  for (const [engine, patch, message] of [
    ['STAMPS', { earning: { units: 1.5 } }, /earning\.units/],
    [
      'POINTS',
      { earning: { mode: 'PROPORTIONAL', units: 2, amountMinor: 0 } },
      /earning\.amountMinor/,
    ],
    ['POINTS', { earning: { mode: 'FIXED' } }, /earning\.units/],
    ['POINTS', {}, /earning\.mode/],
    [
      'STAMPS',
      { rewards: [{ name: 'Café', type: 'ITEM', cost: 0 }] },
      /rewards\[0\]\.cost/,
    ],
    [
      'STAMPS',
      { eligibility: { minimumMinor: 200, maximumMinor: 100 } },
      /eligibility/,
    ],
    ['STAMPS', { limits: { perPeriod: 5 } }, /limits/],
    [
      'STAMPS',
      { expiration: { mode: 'DATE', date: '2027-02-29' } },
      /expiration\.date/,
    ],
    ['STAMPS', { expiration: { mode: 'NONE', days: 10 } }, /expiration\.days/],
    [
      'POINTS',
      { earning: { mode: 'FIXED', units: Number.MAX_SAFE_INTEGER + 1 } },
      /earning\.units/,
    ],
    [
      'POINTS',
      { earning: { mode: 'FIXED', units: 2, script: 'un champ inconnu' } },
      /earning\.script/,
    ],
  ]) {
    assert.throws(
      () => configuration({ name: 'Programme', ...patch }, engine, true),
      message,
    );
  }
});

test('le plafond configurable et la borne intrinsèque des pourcentages sont appliqués', () => {
  const maximum = readMaximumInteger('50');
  assert.equal(maximum, 50);
  assert.throws(
    () => readMaximumInteger('100.5'),
    /LOYALTY_CONFIGURATION_MAX_INTEGER/,
  );
  assert.throws(
    () =>
      configuration(
        { name: 'Tampons', earning: { units: 51 } },
        'STAMPS',
        false,
        maximum,
      ),
    /earning\.units/,
  );
  assert.throws(
    () =>
      configuration(
        {
          name: 'Tampons',
          rewards: [
            {
              name: 'Réduction',
              type: 'PERCENT_DISCOUNT',
              cost: 3,
              discountBasisPoints: 10001,
            },
          ],
        },
        'STAMPS',
      ),
    /rewards\[0\]\.discountBasisPoints/,
  );
});
