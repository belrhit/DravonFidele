import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  apiOrigin,
  serverPlatformAccess,
  serverSession,
} from '../_auth/server';
import { AuthShell, Brand } from '../_auth/shell';
import Logout from '../_auth/logout';

export const metadata: Metadata = { title: 'Espace commerçant' };

const roles = {
  owner: 'Propriétaire',
  manager: 'Responsable',
  employee: 'Collaborateur',
};

export default async function Dashboard() {
  const result = await serverSession();
  if (result.kind === 'anonymous') redirect('/connexion?session=required');
  if (result.kind === 'unavailable') {
    return (
      <AuthShell
        title="Session indisponible"
        description="Le serveur n’a pas pu vérifier votre session."
      >
        <a className="button primary" href="/dashboard">
          Réessayer
        </a>
      </AuthShell>
    );
  }
  const { user, memberships } = result.session;
  if (!user.emailVerified) redirect('/verification-email');
  if (memberships.length === 0) {
    const platform = await serverPlatformAccess();
    if (platform.kind === 'authorized') redirect('/admin');
    return (
      <AuthShell
        title="Accès commerçant indisponible"
        description="Aucune entreprise active n’est associée à votre compte."
      >
        <Logout origin={apiOrigin()} />
      </AuthShell>
    );
  }

  return (
    <div className="dashboard-shell">
      <aside className="dashboard-sidebar">
        <Brand />
        <nav aria-label="Navigation principale">
          <Link href="/dashboard" aria-current="page">
            Vue d’ensemble
          </Link>
          <a href="#compte">Mon compte</a>
        </nav>
        <Logout origin={apiOrigin()} />
      </aside>
      <main className="dashboard-main">
        <header className="dashboard-heading">
          <h1>Espace commerçant</h1>
          <p className="lead">
            Retrouvez les entreprises associées à votre compte.
          </p>
        </header>
        <section className="panel" aria-labelledby="entreprises">
          <h2 id="entreprises">
            {memberships.length === 1 ? 'Votre entreprise' : 'Vos entreprises'}
          </h2>
          <ul className="businesses">
            {memberships.map((company) => (
              <li key={company.tenantId}>
                <strong>{company.legalName}</strong>
                <span>{roles[company.role]}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel" aria-labelledby="modules">
          <h2 id="modules">Modules</h2>
          {memberships.some((company) => company.role === 'owner') ? (
            <Link className="button primary" href="/dashboard/programmes">
              Gérer les programmes de fidélité
            </Link>
          ) : (
            <p className="muted">
              La gestion des programmes est réservée aux propriétaires.
            </p>
          )}
        </section>
        <section className="panel" id="compte" aria-labelledby="account">
          <h2 id="account">Mon compte</h2>
          <dl>
            <dt>Adresse email vérifiée</dt>
            <dd>{user.email}</dd>
          </dl>
        </section>
      </main>
    </div>
  );
}
