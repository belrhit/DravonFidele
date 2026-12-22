'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Feedback } from '../../_auth/shell';
import { consumerRequest, uuid } from '../client';

export function Confirmation({ origin }: { origin: string }) {
  const router = useRouter();
  const [link, setLink] = useState<{ token: string; program?: string }>();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unusable, setUnusable] = useState(false);
  useEffect(() => {
    function readLink() {
      const hash = window.location.hash;
      if (!hash) return;
      // Let Next sync the cleaned URL instead of replaying its old history state.
      window.history.replaceState(null, '', window.location.pathname);
      const fragment = new URLSearchParams(hash.slice(1));
      const token = fragment.get('token');
      const program = fragment.get('programme') ?? undefined;
      setLink(
        token &&
          /^[A-Za-z0-9_-]{43}$/.test(token) &&
          (!program || uuid.test(program))
          ? { token, program }
          : undefined,
      );
      setError('');
      setUnusable(false);
    }
    readLink();
    setReady(true);
    // Opening a new magic link on this page may only change the fragment.
    window.addEventListener('hashchange', readLink);
    return () => window.removeEventListener('hashchange', readLink);
  }, []);
  async function confirm() {
    if (!link || busy || unusable) return;
    setBusy(true);
    setError('');
    try {
      const path = link.program
        ? `/programs/${link.program}/confirm`
        : '/recover/confirm';
      const response = await consumerRequest(origin, path, {
        token: link.token,
      });
      if (response.status === 204) {
        setUnusable(true);
        router.replace('/fidelite/compte');
      } else if ([400, 401, 404, 409, 410].includes(response.status)) {
        setError(
          response.status === 410
            ? 'Ce lien a expiré.'
            : response.status === 409
              ? 'Ce lien a déjà été utilisé.'
              : response.status === 404
                ? 'Ce programme est indisponible.'
                : 'Lien invalide ou remplacé.',
        );
        setUnusable(true);
      } else if (response.status === 429)
        setError('Trop de tentatives. Réessayez plus tard.');
      else setError('Le serveur est indisponible. Réessayez plus tard.');
    } catch {
      setError('Le serveur est indisponible. Réessayez plus tard.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h1>{link?.program ? 'Confirmer mon adhésion' : 'Vérifier mon lien'}</h1>
      {!ready && <p role="status">Lecture du lien…</p>}
      {link && !unusable && (
        <>
          <p>
            {link.program
              ? 'Confirmez votre adhésion et ouvrez votre espace fidélité.'
              : 'Confirmez l’ouverture de votre espace fidélité.'}
          </p>
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={() => void confirm()}
          >
            {busy ? 'Vérification…' : 'Confirmer'}
          </button>
        </>
      )}
      <Feedback>
        {error || (ready && !link ? 'Lien invalide ou incomplet.' : '')}
      </Feedback>
      <Link href={link?.program ? `/fidelite/${link.program}` : '/fidelite'}>
        Demander un nouveau lien
      </Link>
    </>
  );
}
