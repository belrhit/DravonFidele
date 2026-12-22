import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import { opaqueToken } from './credentials';
import { SESSION_TTL } from './auth-settings';

export interface AuthRequest extends IncomingMessage {
  query: Record<string, unknown>;
}

export function validateOrigin(req: AuthRequest, origin: string) {
  const supplied = req.headers.origin;
  if (
    (req.method === 'POST' || supplied !== undefined) &&
    supplied !== origin
  ) {
    throw new ForbiddenException();
  }
}

export function validateRequest(req: AuthRequest, origin: string) {
  validateOrigin(req, origin);
  if (Object.keys(req.query).length) throw new BadRequestException();
  if (
    req.method === 'POST' &&
    req.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !==
      'application/json'
  ) {
    throw new BadRequestException();
  }
}

function name(secure: boolean) {
  return secure ? '__Host-fidelite_session' : 'fidelite_session';
}

export function sessionCookie(secure: boolean, token?: string) {
  return `${name(secure)}=${token ?? ''}; Max-Age=${token ? SESSION_TTL : 0}; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

export function readSessionCookie(req: AuthRequest, secure: boolean) {
  const prefix = `${name(secure)}=`;
  const matches = req.headers.cookie
    ?.split(';')
    .map((value) => value.trim())
    .filter((value) => value.startsWith(prefix));
  const token =
    matches?.length === 1 ? matches[0]?.slice(prefix.length) : undefined;
  return token && opaqueToken.test(token) ? token : undefined;
}
