'use client';

import { useRef, useState } from 'react';
import { authPost, networkError, requestError } from './client';
import { Feedback } from './shell';

export default function Logout({ origin }: { origin: string }) {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function logout() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await authPost(origin, 'logout', {});
      if (response.status === 204) {
        window.location.replace('/connexion');
        return;
      }
      setError(
        requestError(response.status, 'Impossible de vous déconnecter.'),
      );
    } catch {
      setError(networkError);
    }
    pending.current = false;
    setBusy(false);
  }

  return (
    <div className="logout">
      <button
        type="button"
        className="button secondary"
        onClick={logout}
        disabled={busy}
      >
        {busy ? 'Déconnexion…' : 'Se déconnecter'}
      </button>
      <Feedback>{error}</Feedback>
    </div>
  );
}
