import type { LoyaltyEngine } from '../../generated/prisma';

export class LoyaltyConfigurationError extends Error {}

export function invalid(path: string, detail: string): never {
  throw new LoyaltyConfigurationError(`${path} — ${detail}`);
}

export function fields(value: unknown, path: string, keys: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    invalid(path, 'Objet attendu.');
  const object = value as Record<string, unknown>;
  for (const key of Object.keys(object))
    if (!keys.includes(key)) invalid(`${path}.${key}`, 'Champ inconnu.');
  return object;
}

export function identifier(value: unknown, path: string) {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  )
    invalid(path, 'Identifiant invalide.');
  return value.toLowerCase();
}

function list<T>(
  value: unknown,
  path: string,
  parse: (item: unknown, path: string) => T,
) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) invalid(path, 'Liste attendue.');
  return value.map((item, index) => parse(item, `${path}[${index}]`));
}

function unique<T>(values: T[], path: string) {
  if (new Set(values).size !== values.length)
    invalid(path, 'Doublons interdits.');
  return values;
}

export function text(value: unknown, path: string) {
  if (typeof value !== 'string' || !value.trim())
    invalid(path, 'Texte requis.');
  return value.trim();
}

function optionalText(value: unknown, path: string) {
  if (value === undefined || value === '') return '';
  return text(value, path);
}

function choice<T extends string>(
  value: unknown,
  options: readonly T[],
  path: string,
): T {
  if (typeof value !== 'string' || !options.some((option) => option === value))
    invalid(path, `Valeurs autorisées : ${options.join(', ')}.`);
  return value as T;
}

function integer(value: unknown, path: string, min = 1) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min)
    invalid(path, `Entier exact supérieur ou égal à ${min} attendu.`);
  return value;
}

function optionalInteger(value: unknown, path: string, min = 1) {
  return value === undefined ? null : integer(value, path, min);
}

export function engineInput(value: unknown) {
  return choice(value, ['STAMPS', 'POINTS'], 'engine');
}

export function siteIds(value: unknown, path = 'locationIds') {
  return unique(list(value, path, identifier), path);
}

function eligibility(value: unknown, path: string) {
  const input = fields(value === undefined ? {} : value, path, [
    'minimumMinor',
    'maximumMinor',
    'conditions',
    'exclusions',
  ]);
  const minimumMinor = optionalInteger(
    input.minimumMinor,
    `${path}.minimumMinor`,
    0,
  );
  const maximumMinor = optionalInteger(
    input.maximumMinor,
    `${path}.maximumMinor`,
    0,
  );
  if (
    minimumMinor !== null &&
    maximumMinor !== null &&
    minimumMinor > maximumMinor
  )
    invalid(path, 'Le minimum dépasse le maximum.');
  return {
    ...(minimumMinor !== null && { minimumMinor }),
    ...(maximumMinor !== null && { maximumMinor }),
    conditions: optionalText(input.conditions, `${path}.conditions`),
    exclusions: optionalText(input.exclusions, `${path}.exclusions`),
  };
}

function limits(value: unknown, path: string) {
  const input = fields(value === undefined ? {} : value, path, [
    'perTransaction',
    'perPeriod',
    'periodDays',
  ]);
  const perTransaction = optionalInteger(
    input.perTransaction,
    `${path}.perTransaction`,
  );
  const perPeriod = optionalInteger(input.perPeriod, `${path}.perPeriod`);
  const periodDays = optionalInteger(input.periodDays, `${path}.periodDays`);
  if ((perPeriod === null) !== (periodDays === null))
    invalid(path, 'Renseignez ensemble le plafond et la durée de la période.');
  return {
    ...(perTransaction !== null && { perTransaction }),
    ...(perPeriod !== null && periodDays !== null && { perPeriod, periodDays }),
  };
}

function expiration(value: unknown) {
  const input = fields(
    value === undefined ? { mode: 'NONE' } : value,
    'expiration',
    ['mode', 'days', 'date'],
  );
  const mode = choice(
    input.mode,
    ['NONE', 'DURATION', 'DATE'],
    'expiration.mode',
  );
  if (mode !== 'DURATION' && input.days !== undefined)
    invalid('expiration.days', 'Incompatible avec la politique choisie.');
  if (mode !== 'DATE' && input.date !== undefined)
    invalid('expiration.date', 'Incompatible avec la politique choisie.');
  if (mode === 'DURATION')
    return { mode, days: integer(input.days, 'expiration.days') };
  if (mode === 'DATE') {
    const date = text(input.date, 'expiration.date');
    const time = new Date(date);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(time.getTime()) ||
      time.toISOString().slice(0, 10) !== date
    )
      invalid('expiration.date', 'Date calendaire invalide.');
    return { mode, date };
  }
  return { mode };
}

function threshold(value: unknown, path: string) {
  const input = fields(value, path, ['minimumMinor', 'units']);
  return {
    minimumMinor: integer(input.minimumMinor, `${path}.minimumMinor`, 0),
    units: integer(input.units, `${path}.units`),
  };
}

function earning(value: unknown, engine: LoyaltyEngine, complete: boolean) {
  if (engine === 'STAMPS') {
    const input = fields(value === undefined ? {} : value, 'earning', [
      'units',
    ]);
    return {
      units: integer(
        input.units === undefined ? 1 : input.units,
        'earning.units',
      ),
    };
  }
  const input = fields(value === undefined ? {} : value, 'earning', [
    'mode',
    'units',
    'amountMinor',
    'tiers',
    'rounding',
  ]);
  const rounding = choice(
    input.rounding === undefined ? 'FLOOR' : input.rounding,
    ['FLOOR', 'CEIL', 'HALF_UP'],
    'earning.rounding',
  );
  if (!complete && input.mode === undefined) {
    fields(input, 'earning', ['rounding']);
    return { rounding };
  }
  const mode = choice(
    input.mode,
    ['FIXED', 'PROPORTIONAL', 'TIERS'],
    'earning.mode',
  );
  fields(input, 'earning', [
    'mode',
    'rounding',
    ...(mode === 'TIERS' ? ['tiers'] : ['units']),
    ...(mode === 'PROPORTIONAL' ? ['amountMinor'] : []),
  ]);
  if (mode === 'TIERS') {
    const tiers = list(input.tiers, 'earning.tiers', threshold);
    if (!tiers.length) invalid('earning.tiers', 'Ajoutez au moins un palier.');
    unique(
      tiers.map((tier) => tier.minimumMinor),
      'earning.tiers',
    );
    return {
      mode,
      rounding,
      tiers: tiers.sort((a, b) => a.minimumMinor - b.minimumMinor),
    };
  }
  const units = integer(input.units, 'earning.units');
  return mode === 'PROPORTIONAL'
    ? {
        mode,
        rounding,
        units,
        amountMinor: integer(input.amountMinor, 'earning.amountMinor'),
      }
    : { mode, rounding, units };
}

function reward(value: unknown, path: string) {
  const input = fields(value, path, [
    'name',
    'description',
    'type',
    'cost',
    'eligibility',
    'availabilityLimit',
    'locationIds',
    'terms',
    'enabled',
    'discountMinor',
    'discountBasisPoints',
  ]);
  const type = choice(
    input.type,
    ['ITEM', 'FIXED_DISCOUNT', 'PERCENT_DISCOUNT', 'CUSTOM'],
    `${path}.type`,
  );
  const availabilityLimit = optionalInteger(
    input.availabilityLimit,
    `${path}.availabilityLimit`,
  );
  const enabled = input.enabled === undefined ? true : input.enabled;
  if (typeof enabled !== 'boolean')
    invalid(`${path}.enabled`, 'Booléen attendu.');
  const discountMinor =
    type === 'FIXED_DISCOUNT'
      ? integer(input.discountMinor, `${path}.discountMinor`)
      : undefined;
  const discountBasisPoints =
    type === 'PERCENT_DISCOUNT'
      ? integer(input.discountBasisPoints, `${path}.discountBasisPoints`)
      : undefined;
  if (discountBasisPoints !== undefined && discountBasisPoints > 10_000)
    invalid(`${path}.discountBasisPoints`, 'La réduction dépasse 100 %.');
  if (discountMinor === undefined && input.discountMinor !== undefined)
    invalid(
      `${path}.discountMinor`,
      'Incompatible avec ce type de récompense.',
    );
  if (
    discountBasisPoints === undefined &&
    input.discountBasisPoints !== undefined
  )
    invalid(
      `${path}.discountBasisPoints`,
      'Incompatible avec ce type de récompense.',
    );
  return {
    name: text(input.name, `${path}.name`),
    description: optionalText(input.description, `${path}.description`),
    type,
    cost: integer(input.cost, `${path}.cost`),
    eligibility: eligibility(input.eligibility, `${path}.eligibility`),
    ...(availabilityLimit !== null && { availabilityLimit }),
    locationIds: siteIds(input.locationIds, `${path}.locationIds`),
    terms: optionalText(input.terms, `${path}.terms`),
    enabled,
    ...(discountMinor !== undefined && { discountMinor }),
    ...(discountBasisPoints !== undefined && { discountBasisPoints }),
  };
}

export function configuration(
  value: unknown,
  engine: LoyaltyEngine,
  complete = false,
  maximum = Number.MAX_SAFE_INTEGER,
) {
  const input = fields(value, 'configuration', [
    'schemaVersion',
    'name',
    'description',
    'currency',
    'earning',
    'eligibility',
    'limits',
    'expiration',
    'rewards',
    'levels',
  ]);
  if (input.schemaVersion !== undefined && input.schemaVersion !== 1)
    invalid('schemaVersion', 'Version de format non prise en charge.');
  const currency =
    input.currency === undefined ? 'MAD' : text(input.currency, 'currency');
  if (!/^[A-Z]{3}$/.test(currency))
    invalid('currency', 'Code monétaire de trois lettres majuscules attendu.');
  const rewards = list(input.rewards, 'rewards', reward);
  const levels = list(input.levels, 'levels', (value, path) => {
    const level = fields(value, path, ['name', 'minimumUnits']);
    return {
      name: text(level.name, `${path}.name`),
      minimumUnits: integer(level.minimumUnits, `${path}.minimumUnits`),
    };
  });
  if (engine === 'STAMPS' && levels.length)
    invalid('levels', 'Les niveaux sont réservés aux programmes à points.');
  unique(
    levels.map((level) => level.minimumUnits),
    'levels',
  );
  const config = {
    schemaVersion: 1,
    name: text(input.name, 'name'),
    description: optionalText(input.description, 'description'),
    currency,
    earning: earning(input.earning, engine, complete),
    eligibility: eligibility(input.eligibility, 'eligibility'),
    limits: limits(input.limits, 'limits'),
    expiration: expiration(input.expiration),
    rewards,
    levels,
  };
  if (maximum < Number.MAX_SAFE_INTEGER)
    checkNumericBounds(config, '', maximum);
  return config;
}

function checkNumericBounds(value: unknown, path: string, maximum: number) {
  if (typeof value === 'number' && value > maximum)
    invalid(path, `La limite de la plateforme est de ${maximum}.`);
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      checkNumericBounds(entry, `${path}[${index}]`, maximum),
    );
  } else if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      checkNumericBounds(entry, path ? `${path}.${key}` : key, maximum);
    }
  }
}

export function readMaximumInteger(value?: string) {
  if (value === undefined) return Number.MAX_SAFE_INTEGER;
  const maximum = Number(value);
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(maximum))
    throw new Error(
      'LOYALTY_CONFIGURATION_MAX_INTEGER doit être un entier exact strictement positif.',
    );
  return maximum;
}
