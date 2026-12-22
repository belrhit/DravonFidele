import { apiOrigin } from '../../_auth/server';
import { Confirmation } from './confirmation';

export default function ConfirmationPage() {
  return <Confirmation origin={apiOrigin()} />;
}
