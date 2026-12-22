import Link from 'next/link';
import { notFound } from 'next/navigation';
import { apiOrigin } from '../../_auth/server';
import { consumerRequest, uuid } from '../client';
import { RequestLink } from '../request-link';

export default async function EnrollmentPage({
  params,
}: {
  params: Promise<{ programme: string }>;
}) {
  const { programme } = await params;
  if (!uuid.test(programme)) notFound();
  const origin = apiOrigin();
  const response = await consumerRequest(
    origin,
    `/programs/${programme}`,
  ).catch(() => null);
  if (response?.status === 404) return <h1>Programme indisponible</h1>;
  if (!response?.ok)
    return (
      <p role="alert">
        Le serveur est indisponible. Actualisez cette page pour réessayer.
      </p>
    );
  const program: {
    name: string;
    description: string;
    engine: 'STAMPS' | 'POINTS';
  } = await response.json();
  return (
    <>
      <h1>{program.name}</h1>
      {program.description && <p>{program.description}</p>}
      <p>
        Programme à {program.engine === 'STAMPS' ? 'tampons' : 'points'}.
        Vérifiez votre adresse e-mail pour confirmer votre adhésion.
      </p>
      <RequestLink origin={origin} program={programme} />
      <Link href="/fidelite">Retrouver mes adhésions</Link>
    </>
  );
}
