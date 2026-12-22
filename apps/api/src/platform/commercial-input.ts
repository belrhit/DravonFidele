import { BadRequestException } from '@nestjs/common';
import type { ManualPaymentMethod } from '../../generated/prisma';
import { tenantListQuery } from './platform-query';

function invalid(): never {
  throw new BadRequestException();
}

export function body(input: unknown, keys: string[]) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid();
  if (Object.keys(input).some((key) => !keys.includes(key))) invalid();
  return input as Record<string, unknown>;
}

export function text(value: unknown, max: number) {
  if (typeof value !== 'string') invalid();
  const clean = value.trim();
  if (
    !clean ||
    clean.length > max ||
    [...clean].some(
      (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
    )
  )
    invalid();
  return clean;
}

export function optionalText(value: unknown, max: number) {
  return value === undefined ? undefined : text(value, max);
}

export function uuid(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)
  )
    invalid();
  return value.toLowerCase();
}

function amount(value: unknown) {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 2_147_483_647
  )
    invalid();
  return value;
}

export function dateOnly(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^(?:19\d{2}|20\d{2}|21\d{2})-\d{2}-\d{2}$/.test(value)
  )
    invalid();
  const date = new Date(value);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    invalid();
  return date;
}

export function commercialList(query: Record<string, unknown>) {
  if ('status' in query) invalid();
  const { limit, offset } = tenantListQuery(query);
  return { limit, offset };
}

export function noQuery(query: Record<string, unknown>) {
  if (Object.keys(query).length) invalid();
}

export function planInput(input: unknown, creating: boolean) {
  const fields = ['name', 'description', 'annualPriceMinor', 'currency'];
  const data = body(input, creating ? [...fields, 'code'] : fields);
  const code = creating ? text(data.code, 32) : undefined;
  if (code && !/^[a-z][a-z0-9_-]*$/.test(code)) invalid();
  if (data.currency !== 'MAD') invalid();
  return {
    code,
    name: text(data.name, 120),
    description: text(data.description, 500),
    annualPriceMinor: amount(data.annualPriceMinor),
    currency: data.currency,
  };
}

export function subscriptionInput(input: unknown) {
  const data = body(input, ['key', 'planId', 'startsOn']);
  return {
    key: uuid(data.key),
    planId: uuid(data.planId),
    startsOn: dateOnly(data.startsOn),
  };
}

export function paymentInput(input: unknown) {
  const data = body(input, [
    'key',
    'amountMinor',
    'currency',
    'method',
    'methodDetail',
    'externalReference',
    'paidOn',
    'note',
  ]);
  const { method, currency } = data;
  if (method !== 'bank_transfer' && method !== 'cash' && method !== 'other')
    invalid();
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) invalid();
  const paymentMethod: ManualPaymentMethod = method;
  const methodDetail = optionalText(data.methodDetail, 120);
  if ((method === 'other') !== Boolean(methodDetail)) invalid();
  return {
    key: uuid(data.key),
    amountMinor: amount(data.amountMinor),
    currency,
    method: paymentMethod,
    methodDetail,
    externalReference: optionalText(data.externalReference, 120),
    paidOn: dateOnly(data.paidOn),
    note: optionalText(data.note, 500),
  };
}

export function reasonInput(input: unknown) {
  const data = body(input, ['key', 'reason']);
  return { key: uuid(data.key), reason: text(data.reason, 500) };
}

export function statusInput(input: unknown) {
  const data = body(input, ['operation', 'reason']);
  const { operation } = data;
  if (
    operation !== 'activate' &&
    operation !== 'suspend' &&
    operation !== 'reactivate'
  )
    invalid();
  return {
    operation,
    reason:
      operation === 'suspend'
        ? text(data.reason, 500)
        : optionalText(data.reason, 500),
  };
}
