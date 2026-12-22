import { cookies } from 'next/headers';
import type { Session } from './client';

export function apiOrigin() {
  const port = process.env.API_PORT ?? '4404';
  if (!/^[1-9]\d*$/.test(port) || Number(port) > 65535) {
    throw new Error('API_PORT invalide.');
  }
  return `http://127.0.0.1:${port}`;
}

async function sessionCookieHeader() {
  const jar = await cookies();
  const sessionCookies = [
    'fidelite_session',
    '__Host-fidelite_session',
  ].flatMap((name) => {
    const value = jar.get(name)?.value;
    return value && /^[A-Za-z0-9_-]{43}$/.test(value)
      ? [`${name}=${value}`]
      : [];
  });
  return sessionCookies.join('; ');
}

export async function sessionRequest(
  path: '/v1/auth/me' | `/v1/platform/${string}`,
) {
  const cookie = await sessionCookieHeader();
  if (!cookie) return null;
  return fetch(`${apiOrigin()}${path}`, {
    headers: { Cookie: cookie },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
}

export async function serverSession() {
  try {
    const response = await sessionRequest('/v1/auth/me');
    if (!response || response.status === 401)
      return { kind: 'anonymous' } as const;
    if (response.ok) {
      const session: Session = await response.json();
      return { kind: 'authenticated', session } as const;
    }
  } catch {
    return { kind: 'unavailable' } as const;
  }
  return { kind: 'unavailable' } as const;
}

export async function serverPlatformAccess() {
  try {
    const response = await sessionRequest('/v1/platform/me');
    if (!response || response.status === 401)
      return { kind: 'anonymous' } as const;
    if (response.status === 403) return { kind: 'forbidden' } as const;
    if (response.status === 200) {
      const identity: {
        user: { id: string; email: string };
        permission: 'platform_admin';
        assurance: 'local_password_verified_email';
      } = await response.json();
      if (identity.permission === 'platform_admin')
        return { kind: 'authorized', identity } as const;
    }
  } catch {
    return { kind: 'unavailable' } as const;
  }
  return { kind: 'unavailable' } as const;
}
