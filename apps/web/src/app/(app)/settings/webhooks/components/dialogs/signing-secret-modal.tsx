'use client';

import { LoadError } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { formatDateTime } from '@/lib/format-date';
import { useSigningSecret } from '../../hooks/use-signing-secret';
import { SECRET_USE_NOTE } from '../../utils/webhook-dialog';
import type { WebhookRow } from '../../utils/webhook-row';
import { SecretFrame } from './secret-frame';

/** Signing Secret in the row menu: the current secret, read again on every opening. */
export function SigningSecretModal({ webhook, onClose }: { webhook: WebhookRow; onClose: () => void }) {
  const { state, retry } = useSigningSecret(webhook.id);
  const { name, previousSecretExpiresAt } = webhook;

  if (state.status === 'failed') {
    return (
      <SimpleModal isOpen onClose={onClose} title="Signing Secret" className="max-w-2xl">
        <LoadError message={`Couldn't read the signing secret. ${state.message}`} onRetry={retry} />
      </SimpleModal>
    );
  }
  return (
    <SecretFrame
      title="Signing Secret"
      webhookName={name}
      secret={state.status === 'read' ? state.secret : null}
      onClose={onClose}
    >
      {previousSecretExpiresAt && (
        <p>The secret before this one keeps working until {formatDateTime(previousSecretExpiresAt)}.</p>
      )}
      <p>{SECRET_USE_NOTE}</p>
    </SecretFrame>
  );
}
