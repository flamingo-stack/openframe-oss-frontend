'use client';

import { type IssuedSecret, SECRET_USE_NOTE } from '../../utils/webhook-dialog';
import { SecretFrame } from './secret-frame';

/** The secret a new or regenerated webhook was given. */
export function IssuedSecretModal({ issued, onClose }: { issued: IssuedSecret; onClose: () => void }) {
  return (
    <SecretFrame title={issued.title} webhookName={issued.webhookName} secret={issued.secret} onClose={onClose}>
      {issued.note && <p>{issued.note}</p>}
      <p>{SECRET_USE_NOTE} You can copy the secret again any time from the row menu.</p>
    </SecretFrame>
  );
}
