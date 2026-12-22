import Link from 'next/link';
import { apiOrigin } from '../_auth/server';
import { RequestLink } from './request-link';

export default function RecoveryPage() {
  return (
    <>
      <h1>Retrouver mes adhésions</h1>
      <p>Utilisez l’adresse avec laquelle vous avez confirmé une adhésion.</p>
      <RequestLink origin={apiOrigin()} />
      <Link href="/fidelite/compte">Ouvrir mon espace fidélité</Link>
    </>
  );
}
