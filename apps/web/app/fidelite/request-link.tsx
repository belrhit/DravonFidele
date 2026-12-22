'use client';

import { useState, type FormEvent } from 'react';
import { Feedback } from '../_auth/shell';
import { consumerRequest } from './client';

export function RequestLink({
  origin,
  program,
}: {
  origin: string;
  program?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (busy) return;
    setBusy(true);
    setError('');
    setSent(false);
    try {
      const email = String(form.get('email') ?? '');
      const response = await consumerRequest(
        origin,
        program ? `/programs/${program}/enroll` : '/recover',
        program
          ? { email, marketing: form.get('marketing') === 'on' }
          : { email },
      );
      if (response.status === 202) setSent(true);
      else if (response.status === 400)
        setError('Vérifiez votre adresse e-mail.');
      else if (response.status === 429)
        setError('Trop de demandes. Réessayez plus tard.');
      else setError('La demande a échoué. Réessayez plus tard.');
    } catch {
      setError('Le serveur est indisponible. Réessayez plus tard.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="auth-form" method="post" onSubmit={submit}>
      <label className="field">
        Adresse e-mail
        <input
          required
          type="email"
          name="email"
          autoComplete="email"
          maxLength={254}
        />
      </label>
      {program && (
        <label>
          <input type="checkbox" name="marketing" /> J’accepte de recevoir par
          e-mail les offres du commerçant liées à ce programme. (facultatif)
        </label>
      )}
      <button className="button primary" disabled={busy}>
        {busy ? 'Envoi en cours…' : 'Demander un lien'}
      </button>
      {sent && (
        <p role="status">
          Si la demande peut être traitée, vous recevrez un lien valable 15
          minutes. Ouvrez-le pour confirmer.
        </p>
      )}
      <Feedback>{error}</Feedback>
    </form>
  );
}
