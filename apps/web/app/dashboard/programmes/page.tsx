import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { apiOrigin, serverSession } from '../../_auth/server';
import { Brand } from '../../_auth/shell';
import Logout from '../../_auth/logout';
import { Programs } from './programs';

export const metadata: Metadata = { title: 'Programmes de fidélité' };

export default async function ProgramsPage() {
  const result = await serverSession();
  if (result.kind === 'anonymous') redirect('/connexion?session=required');
  if (result.kind === 'authenticated' && !result.session.user.emailVerified)
    redirect('/verification-email');
  const owners =
    result.kind === 'authenticated'
      ? result.session.memberships.filter(
          (membership) => membership.role === 'owner',
        )
      : [];

  return (
    <div className="dashboard-shell">
      <aside className="dashboard-sidebar">
        <Brand />
        <nav aria-label="Navigation principale">
          <Link href="/dashboard">Vue d’ensemble</Link>
          <Link href="/dashboard/programmes" aria-current="page">
            Programmes de fidélité
          </Link>
        </nav>
        <Logout origin={apiOrigin()} />
      </aside>
      <main className="dashboard-main loyalty-main">
        <header className="dashboard-heading">
          <h1>Programmes de fidélité</h1>
        </header>
        {result.kind === 'unavailable' ? (
          <p role="alert">
            La session est indisponible. Actualisez cette page pour réessayer.
          </p>
        ) : owners.length ? (
          <Programs origin={apiOrigin()} owners={owners} />
        ) : (
          <p role="alert">
            L’accès aux programmes est réservé aux propriétaires d’entreprise.
          </p>
        )}
      </main>
    </div>
  );
}
