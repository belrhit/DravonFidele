import { apiOrigin } from '../../_auth/server';
import { Account } from './account';

export default function ConsumerAccountPage() {
  return <Account origin={apiOrigin()} />;
}
