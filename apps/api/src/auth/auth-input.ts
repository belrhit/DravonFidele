import { BadRequestException } from '@nestjs/common';
import { opaqueToken } from './credentials';

function invalid(): never {
  throw new BadRequestException('Données d’authentification invalides.');
}

function fields(body: unknown, names: readonly string[]) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalid();
  const keys = Object.keys(body);
  if (keys.length !== names.length || !keys.every((key) => names.includes(key)))
    invalid();
  return body as Record<string, unknown>;
}

function string(value: unknown, min: number, max: number): string {
  if (typeof value !== 'string' || value.length < min || value.length > max)
    invalid();
  return value;
}

function credentials(data: Record<string, unknown>, minimum: number) {
  const email = string(data.email, 3, 254).trim().toLowerCase();
  const password = string(data.password, minimum, 128);
  const [local, domain, extra] = email.split('@');
  const labels = domain?.split('.') ?? [];
  const tld = labels.at(-1) ?? '';
  if (
    !local ||
    extra !== undefined ||
    local.length > 64 ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local) ||
    labels.length < 2 ||
    !/^[a-z]{2,63}$/.test(tld) ||
    labels.some(
      (label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label),
    ) ||
    Buffer.byteLength(password) > 256
  )
    invalid();
  return { email, password };
}

export function newCredentials(body: unknown) {
  return credentials(fields(body, ['email', 'password']), 12);
}

export function loginInput(body: unknown) {
  return credentials(fields(body, ['email', 'password']), 1);
}

export function registerInput(body: unknown) {
  const data = fields(body, [
    'email',
    'password',
    'legalName',
    'timezone',
    'locale',
  ]);
  const legalName =
    typeof data.legalName === 'string' ? data.legalName.trim() : data.legalName;
  const name = string(legalName, 1, 160);
  if (
    [...name].some(
      (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
    )
  )
    invalid();
  const timezone = string(data.timezone, 1, 100);
  const locale = string(data.locale, 2, 35);
  try {
    if (!/^[a-z]+(?:\/[a-z0-9_+/-]+)*$/i.test(timezone)) invalid();
    new Intl.DateTimeFormat('fr', { timeZone: timezone });
    const [canonical] = Intl.getCanonicalLocales(locale);
    if (!canonical) invalid();
    return {
      ...credentials(data, 12),
      legalName: name,
      timezone,
      locale: canonical,
    };
  } catch {
    return invalid();
  }
}

export function verificationInput(body: unknown) {
  const token = string(fields(body, ['token']).token, 43, 43);
  if (!opaqueToken.test(token)) invalid();
  return token;
}

export function logoutInput(body: unknown) {
  fields(body, []);
}
