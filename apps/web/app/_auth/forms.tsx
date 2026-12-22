'use client';

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import {
  authPost,
  networkError,
  registrationError,
  requestError,
  sessionDestination,
  type Registration,
  type Session,
} from './client';
import { Feedback } from './shell';

function Password({ registration = false }: { registration?: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label htmlFor="password">Mot de passe</label>
      <div className="password-field">
        <input
          id="password"
          name="password"
          type={visible ? 'text' : 'password'}
          autoComplete={registration ? 'new-password' : 'current-password'}
          minLength={registration ? 12 : undefined}
          maxLength={128}
          aria-describedby={registration ? 'password-hint' : undefined}
          required
        />
        <button
          type="button"
          className="text-button"
          onClick={() => setVisible(!visible)}
          aria-controls="password"
        >
          {visible ? 'Masquer' : 'Afficher'}
        </button>
      </div>
      {registration && <small id="password-hint">12 caractères minimum.</small>}
    </div>
  );
}

function Field({
  name,
  label,
  children,
}: {
  name: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {children}
    </div>
  );
}

export function AuthForm({
  origin,
  mode,
}: {
  origin: string;
  mode: 'register' | 'login';
}) {
  const router = useRouter();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const registration = mode === 'register';
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    setError('');
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? '');
    const credentials = {
      email: value('email').trim().toLowerCase(),
      password: value('password'),
    };
    const signup: Registration = {
      ...credentials,
      legalName: value('legalName').trim(),
      timezone: value('timezone').trim(),
      locale: value('locale').trim(),
    };
    if (registration) {
      const invalid = registrationError(signup);
      if (invalid) {
        setError(invalid);
        return;
      }
    }
    pending.current = true;
    setBusy(true);
    let navigating = false;
    try {
      const response = await authPost(
        origin,
        mode,
        registration ? signup : credentials,
      );
      if (registration && response.status === 202) {
        router.replace('/verification-email');
        navigating = true;
      } else if (!registration && response.status === 204) {
        const me = await fetch(`${origin}/v1/auth/me`, {
          credentials: 'include',
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });
        if (me.ok) {
          const session: Session = await me.json();
          window.location.replace(sessionDestination(session));
          navigating = true;
        } else {
          setError(
            me.status === 401
              ? 'Votre session n’a pas été établie. Vérifiez que les cookies sont autorisés.'
              : requestError(me.status, 'Impossible de lire la session.'),
          );
        }
      } else {
        setError(
          !registration && response.status === 401
            ? 'Email ou mot de passe incorrect.'
            : requestError(
                response.status,
                'Vérifiez les informations saisies.',
              ),
        );
      }
    } catch {
      setError(networkError);
    } finally {
      if (!navigating) {
        pending.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <form
      method="post"
      onSubmit={submit}
      className="auth-form"
      aria-busy={busy}
    >
      {registration && (
        <Field name="legalName" label="Nom de l’entreprise">
          <input
            id="legalName"
            name="legalName"
            autoComplete="organization"
            maxLength={160}
            required
          />
        </Field>
      )}
      <Field name="email" label="Adresse email">
        <input
          id="email"
          name="email"
          type="email"
          autoComplete={registration ? 'email' : 'username'}
          maxLength={254}
          required
        />
      </Field>
      <Password registration={registration} />
      {registration && (
        <div className="field-row">
          <Field name="timezone" label="Fuseau horaire">
            <input
              id="timezone"
              name="timezone"
              defaultValue="Africa/Casablanca"
              maxLength={100}
              required
            />
          </Field>
          <Field name="locale" label="Langue et région">
            <input
              id="locale"
              name="locale"
              defaultValue="fr-MA"
              minLength={2}
              maxLength={35}
              required
            />
          </Field>
        </div>
      )}
      <Feedback>{error}</Feedback>
      <button
        type="submit"
        className="button primary"
        disabled={!ready || busy}
      >
        {busy
          ? registration
            ? 'Création en cours…'
            : 'Connexion en cours…'
          : registration
            ? 'Créer mon compte'
            : 'Se connecter'}
      </button>
    </form>
  );
}
