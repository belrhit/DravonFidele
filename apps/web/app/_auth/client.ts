export type Session = {
  user: { id: string; email: string; emailVerified: boolean };
  expiresAt: string;
  memberships: {
    tenantId: string;
    role: 'owner' | 'manager' | 'employee';
    legalName: string;
  }[];
};

export type Registration = {
  email: string;
  password: string;
  legalName: string;
  timezone: string;
  locale: string;
};

export function registrationError(data: Registration): string | undefined {
  if (!data.legalName.trim() || data.legalName.trim().length > 160)
    return 'Indiquez un nom d’entreprise de 1 à 160 caractères.';
  if (
    data.password.length < 12 ||
    data.password.length > 128 ||
    new TextEncoder().encode(data.password).length > 256
  ) {
    return 'Choisissez un mot de passe de 12 à 128 caractères, dans la limite de 256 octets.';
  }
  try {
    new Intl.DateTimeFormat('fr', { timeZone: data.timezone });
    if (!Intl.getCanonicalLocales(data.locale).length)
      return 'Indiquez une langue valide, par exemple fr-MA.';
  } catch {
    return 'Vérifiez le fuseau horaire et la langue.';
  }
}

export type AuthAction = 'register' | 'login' | 'logout' | 'verify-email';

export async function authPost(
  origin: string,
  action: AuthAction,
  body: object,
) {
  return fetch(`${origin}/v1/auth/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });
}

export const networkError =
  'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.';

export function requestError(status: number, invalid: string): string {
  if (status === 400) return invalid;
  if (status === 403)
    return 'Cette adresse Web n’est pas autorisée à contacter l’API.';
  if (status === 429)
    return 'Trop de tentatives. Patientez avant de réessayer.';
  return 'Le serveur ne peut pas traiter la demande pour le moment. Réessayez.';
}

export function sessionDestination(session: Session) {
  return session.user.emailVerified ? '/dashboard' : '/verification-email';
}

export function readVerificationFragment(hash: string) {
  if (!hash || hash === '#') return { kind: 'pending' } as const;
  const values = new URLSearchParams(hash.slice(1)).getAll('token');
  const token = values.length === 1 ? values[0] : undefined;
  if (token && /^[A-Za-z0-9_-]{43}$/.test(token))
    return { kind: 'ready', token } as const;
  return { kind: 'invalid' } as const;
}
