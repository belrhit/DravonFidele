import { BadRequestException } from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import { opaqueToken } from '../auth/credentials';

function input(body: unknown, keys: readonly string[]) {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !keys.includes(key))
  )
    throw new BadRequestException('Formulaire invalide.');
  return body as Record<string, unknown>;
}

export function consumerEmail(value: unknown) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  const [local, domain, extra] = email.split('@');
  if (
    email.length > 254 ||
    !local ||
    local.length > 64 ||
    !domain ||
    extra !== undefined ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local) ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)
  )
    throw new BadRequestException('Adresse e-mail invalide.');
  return email;
}

export function linkRequest(body: unknown, enrollment: boolean) {
  const data = input(body, enrollment ? ['email', 'marketing'] : ['email']);
  if (data.marketing !== undefined && typeof data.marketing !== 'boolean')
    throw new BadRequestException('Choix marketing invalide.');
  return {
    email: consumerEmail(data.email),
    marketing: data.marketing === true,
  };
}

export function linkConfirmation(body: unknown) {
  const { token } = input(body, ['token']);
  if (typeof token !== 'string' || !opaqueToken.test(token))
    throw new BadRequestException('Lien invalide.');
  return token;
}

export function logoutInput(body: unknown) {
  input(body, []);
}

function cookieName(secure: boolean) {
  return secure ? '__Host-fidelite_consumer' : 'fidelite_consumer';
}

export function consumerCookie(req: IncomingMessage, secure: boolean) {
  const prefix = cookieName(secure) + '=';
  const matches = req.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(prefix));
  const token =
    matches?.length === 1 ? matches[0]?.slice(prefix.length) : undefined;
  return token && opaqueToken.test(token) ? token : undefined;
}

export function writeConsumerCookie(
  secure: boolean,
  maxAge: number,
  token = '',
) {
  return `${cookieName(secure)}=${token}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

export const MARKETING_NOTICE =
  'J’accepte de recevoir par e-mail les offres du commerçant liées à ce programme.';
