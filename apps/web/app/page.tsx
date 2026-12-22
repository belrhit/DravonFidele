import Link from 'next/link';
import { apiOrigin } from './_auth/server';

export const dynamic = 'force-dynamic';

export default function Home() {
  const healthUrl = `${apiOrigin()}/v1/health`;

  return (
    <main className="local-diagnostic">
      <h1>Diagnostic local</h1>
      <p>Le serveur web répond.</p>
      <p>
        Vérifiez le processus API sur <a href={healthUrl}>GET /v1/health</a>.
      </p>
      <nav className="local-actions" aria-label="Accès commerçant">
        <Link className="button primary" href="/connexion">
          Se connecter
        </Link>
        <Link className="button secondary" href="/inscription">
          Créer un compte
        </Link>
      </nav>
    </main>
  );
}
