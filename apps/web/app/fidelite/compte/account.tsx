'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { consumerRequest } from '../client';
import { Feedback } from '../../_auth/shell';

type Enrollment = {
  id: string;
  name: string;
  status: string;
  joinedAt: string;
  version: { number: number };
};
type AccountState =
  | { kind: 'loading' | 'anonymous' | 'error' }
  | { kind: 'authenticated'; enrollments: Enrollment[] };

export function Account({ origin }: { origin: string }) {
  const [account, setAccount] = useState<AccountState>({ kind: 'loading' });
  const [leaving, setLeaving] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  useEffect(() => {
    let live = true;
    consumerRequest(origin, '/enrollments')
      .then(async (response) => {
        const result: AccountState = response.ok
          ? { kind: 'authenticated', enrollments: await response.json() }
          : { kind: response.status === 401 ? 'anonymous' : 'error' };
        if (live) setAccount(result);
      })
      .catch(() => {
        if (live) setAccount({ kind: 'error' });
      });
    return () => {
      live = false;
    };
  }, [origin]);
  async function logout() {
    setLeaving(true);
    setLogoutError('');
    try {
      const response = await consumerRequest(origin, '/logout', {});
      if (!response.ok) throw new Error();
      setAccount({ kind: 'anonymous' });
    } catch {
      setLogoutError('La déconnexion a échoué. Réessayez.');
    } finally {
      setLeaving(false);
    }
  }
  return (
    <>
      <h1>Mes adhésions</h1>
      {account.kind === 'loading' && (
        <p role="status">Chargement des adhésions…</p>
      )}
      {account.kind === 'error' && (
        <p role="alert">
          Le serveur est indisponible. Actualisez cette page pour réessayer.
        </p>
      )}
      {account.kind === 'anonymous' && (
        <Link href="/fidelite">Recevoir un lien de connexion</Link>
      )}
      {account.kind === 'authenticated' && (
        <>
          {!account.enrollments.length && <p>Aucune adhésion confirmée.</p>}
          <ul className="businesses">
            {account.enrollments.map((enrollment) => (
              <li key={enrollment.id}>
                <strong>{enrollment.name}</strong>
                <span>
                  Version {enrollment.version.number} ·{' '}
                  {enrollment.status === 'active'
                    ? 'Active'
                    : enrollment.status}
                </span>
                <span>
                  Adhésion du{' '}
                  {new Date(enrollment.joinedAt).toLocaleDateString('fr-MA')}
                </span>
                <span>
                  Référence <code>{enrollment.id}</code>
                </span>
              </li>
            ))}
          </ul>
          <button
            className="button secondary"
            type="button"
            disabled={leaving}
            onClick={() => void logout()}
          >
            Se déconnecter
          </button>
          <Feedback>{logoutError}</Feedback>
        </>
      )}
    </>
  );
}
