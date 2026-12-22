import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthForm } from '../_auth/forms';
import { apiOrigin } from '../_auth/server';
import { AuthShell } from '../_auth/shell';

export const metadata: Metadata = { title: 'Connexion' };
export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string }>;
}) {
  const { session } = await searchParams;
  return (
    <AuthShell
      title="Connexion"
      description="Accédez à votre espace Fidélité."
      footer={
        <>
          Vous découvrez Fidélité ?{' '}
          <Link href="/inscription">Créer un compte</Link>
        </>
      }
    >
      {session === 'required' && (
        <p className="feedback" role="status">
          Connectez-vous pour accéder à votre espace. Si votre session a expiré,
          reconnectez-vous.
        </p>
      )}
      <AuthForm origin={apiOrigin()} mode="login" />
    </AuthShell>
  );
}
