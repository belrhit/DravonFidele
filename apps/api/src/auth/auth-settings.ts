export const SESSION_TTL = 8 * 60 * 60;
export const VERIFICATION_TTL = 24 * 60 * 60;

export interface VerificationTransport {
  sendVerification(message: {
    email: string;
    token: string;
    expiresAt: Date;
    consumer?: { programId?: string };
  }): Promise<void>;
}

export function readCookieSecurity(env: NodeJS.ProcessEnv) {
  const override = env.AUTH_COOKIE_SECURE;
  if (override !== undefined && override !== 'true' && override !== 'false') {
    throw new Error('AUTH_COOKIE_SECURE doit valoir true ou false.');
  }
  if (env.NODE_ENV === 'production' && override === 'false') {
    throw new Error('Le cookie de session doit être Secure en production.');
  }
  return env.NODE_ENV === 'production' || override === 'true';
}
