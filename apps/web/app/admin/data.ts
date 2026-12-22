import { notFound, redirect } from 'next/navigation';
import { sessionRequest } from '../_auth/server';

export class AdminReadError extends Error {
  constructor(readonly status: number) {
    super('Lecture de la plateforme indisponible.');
  }
}

export async function readAdmin<T>(path: string): Promise<T> {
  let response: Response | null;
  try {
    response = await sessionRequest(`/v1/platform/${path}`);
  } catch {
    throw new AdminReadError(503);
  }
  if (!response || response.status === 401)
    redirect('/connexion?session=required');
  if (response.status === 403 || response.status === 404) notFound();
  if (!response.ok) throw new AdminReadError(response.status);
  try {
    return (await response.json()) as T;
  } catch {
    throw new AdminReadError(503);
  }
}
