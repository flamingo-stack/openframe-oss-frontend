'use client';

import type { WebhookDialog } from '../../utils/webhook-dialog';
import { WebhookFormModal } from '../form/webhook-form-modal';
import { DeleteWebhookDialog } from './delete-webhook-dialog';
import { DisableWebhookDialog } from './disable-webhook-dialog';
import { IssuedSecretModal } from './issued-secret-modal';
import { RegenerateSecretModal } from './regenerate-secret-modal';
import { SigningSecretModal } from './signing-secret-modal';
import { TestEventModal } from './test-event-modal';

interface WebhookDialogsProps {
  dialog: WebhookDialog;
  onOpen: (dialog: WebhookDialog) => void;
  onClose: () => void;
}

/** The Webhooks page's open dialog. Adding and regenerating lead to the dialog that shows the new secret. */
export function WebhookDialogs({ dialog, onOpen, onClose }: WebhookDialogsProps) {
  switch (dialog.kind) {
    case 'add':
      return <WebhookFormModal onClose={onClose} onCreated={issued => onOpen({ kind: 'issued', issued })} />;
    case 'edit':
      return <WebhookFormModal webhook={dialog.webhook} delivery={dialog.delivery} onClose={onClose} />;
    case 'test':
      return <TestEventModal webhook={dialog.webhook} delivery={dialog.delivery} onClose={onClose} />;
    case 'secret':
      return <SigningSecretModal webhook={dialog.webhook} onClose={onClose} />;
    case 'regenerate':
      return (
        <RegenerateSecretModal
          webhook={dialog.webhook}
          onClose={onClose}
          onRegenerated={issued => onOpen({ kind: 'issued', issued })}
        />
      );
    case 'issued':
      return <IssuedSecretModal issued={dialog.issued} onClose={onClose} />;
    case 'disable':
      return <DisableWebhookDialog webhook={dialog.webhook} onClose={onClose} />;
    case 'delete':
      return <DeleteWebhookDialog webhook={dialog.webhook} onClose={onClose} />;
  }
}
