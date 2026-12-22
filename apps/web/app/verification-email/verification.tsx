'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  authPost,
  networkError,
  readVerificationFragment,
  requestError,
} from '../_auth/client';
import { Feedback } from '../_auth/shell';

export default function Verification({ origin }: { origin: string }) {
  const pending = useRef(false);
  const token = useRef<string | null>(null);
  const [state, setState] = useState<
    'pending' | 'ready' | 'invalid' | 'verified'
  >('pending');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function readLink() {
      if (!window.location.hash) return;
      const parsed = readVerificationFragment(window.location.hash);
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname,
      );
      if (pending.current) return;
      token.current = parsed.kind === 'ready' ? parsed.token : null;
      setError('');
      setState(parsed.kind);
    }
    readLink();
    window.addEventListener('hashchange', readLink);
    return () => window.removeEventListener('hashchange', readLink);
  }, []);

  async function verify() {
    if (!token.current || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await authPost(origin, 'verify-email', {
        token: token.current,
      });
      if (response.status === 204 || response.status === 400) {
        token.current = null;
        setState(response.status === 204 ? 'verified' : 'invalid');
      } else {
        setError(
          requestError(response.status, 'Lien de vérification invalide.'),
        );
      }
    } catch {
      setError(networkError);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="verification-flow">
      {state === 'pending' && (
        <p className="feedback" role="status">
          Vérification en attente. Ouvrez votre lien de vérification pour
          continuer.
        </p>
      )}
      {state === 'ready' && (
        <p className="feedback" role="status">
          Confirmez pour vérifier votre adresse email.
        </p>
      )}
      {state === 'invalid' && (
        <Feedback>
          Ce lien est invalide, a expiré ou a déjà été utilisé.
        </Feedback>
      )}
      {state === 'verified' && (
        <p className="feedback success" role="status">
          Votre adresse email est vérifiée. Vous pouvez accéder à votre espace.
        </p>
      )}
      <Feedback>{error}</Feedback>
      {state === 'ready' && (
        <button
          type="button"
          className="button primary"
          onClick={verify}
          disabled={busy}
          aria-busy={busy}
        >
          {busy ? 'Vérification en cours…' : 'Vérifier mon adresse'}
        </button>
      )}
      {state === 'verified' && (
        <Link href="/dashboard" className="button primary">
          Accéder à mon espace
        </Link>
      )}
      {state !== 'verified' && (
        <Link href="/connexion" className="button secondary">
          Retour à la connexion
        </Link>
      )}
    </div>
  );
}
