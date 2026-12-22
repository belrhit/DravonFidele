import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthForm } from '../_auth/forms';
import { apiOrigin } from '../_auth/server';
import { AuthShell } from '../_auth/shell';

export const metadata: Metadata = { title: 'Inscription' };
export const dynamic = 'force-dynamic';

export default function RegisterPage() {
  return (
    <AuthShell
      title="Créez votre compte"
      description="Renseignez les informations de votre entreprise pour ouvrir votre espace commerçant."
      footer={
        <>
          Vous avez déjà un compte ? <Link href="/connexion">Se connecter</Link>
        </>
      }
    >
      <AuthForm origin={apiOrigin()} mode="register" />
    </AuthShell>
  );
}
