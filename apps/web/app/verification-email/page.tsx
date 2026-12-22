import type { Metadata } from 'next';
import { apiOrigin } from '../_auth/server';
import { AuthShell } from '../_auth/shell';
import Verification from './verification';

export const metadata: Metadata = {
  title: 'Vérification email',
  referrer: 'no-referrer',
};
export const dynamic = 'force-dynamic';

export default function VerificationPage() {
  return (
    <AuthShell
      title="Vérifiez votre adresse"
      description="La vérification de votre email est requise pour accéder à votre espace."
      footer="En développement, aucun email réel n’est envoyé. Le transport local peut être activé pour la recette."
    >
      <Verification origin={apiOrigin()} />
    </AuthShell>
  );
}
