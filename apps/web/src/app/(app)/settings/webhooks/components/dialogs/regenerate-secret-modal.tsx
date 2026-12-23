'use client';

import { Button, Label, RadioGroupBlock } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useId, useState } from 'react';
import { graphql, useMutation, useRelayEnvironment } from 'react-relay';
import type { regenerateSecretModalMutation as RotateMutationType } from '@/__generated__/regenerateSecretModalMutation.graphql';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { formatDateTime } from '@/lib/format-date';
import { forgetAnsweredSecret } from '../../utils/forget-secret';
import type { IssuedSecret } from '../../utils/webhook-dialog';
import { webhookRequestErrorMessage, webhookUserErrorMessage } from '../../utils/webhook-errors';
import type { WebhookRow } from '../../utils/webhook-row';

const rotateMutation = graphql`
  mutation regenerateSecretModalMutation($id: ID!, $oldSecretValidForSeconds: Int) {
    rotateWebhookEndpointSecret(id: $id, oldSecretValidForSeconds: $oldSecretValidForSeconds) {
      signingSecret
      previousSecretExpiresAt
      userErrors {
        code
        message
      }
    }
  }
`;

/** How long the old secret keeps working; a day is the API's longest and its default. */
const OVERLAPS = [
  { value: '86400', label: 'For 24 hours' },
  { value: '43200', label: 'For 12 hours' },
  { value: '3600', label: 'For 1 hour' },
  {
    value: '0',
    label: 'Stop it now',
    description: 'Deliveries fail your check until the receiver has the new secret.',
  },
];

interface RegenerateSecretModalProps {
  webhook: WebhookRow;
  onClose: () => void;
  onRegenerated: (issued: IssuedSecret) => void;
}

/** Gives a webhook a new signing secret, after asking how long the old one still works beside it. */
export function RegenerateSecretModal({ webhook, onClose, onRegenerated }: RegenerateSecretModalProps) {
  const { toast } = useToast();
  const environment = useRelayEnvironment();
  const labelId = useId();
  const [overlap, setOverlap] = useState(OVERLAPS[0].value);
  const [commit, isPending] = useMutation<RotateMutationType>(rotateMutation);
  const fail = (description: string) => {
    toast({ title: 'Could not regenerate the secret', description, variant: 'destructive' });
  };

  const regenerate = () => {
    const variables = { id: webhook.id, oldSecretValidForSeconds: Number(overlap) };
    commit({
      variables,
      // The answer holds no webhook: its row learns here until when the old secret works.
      updater: store => {
        const answer = store.getRootField('rotateWebhookEndpointSecret');
        if (!answer?.getValue('signingSecret')) return;
        store.get(webhook.id)?.setValue(answer.getValue('previousSecretExpiresAt'), 'previousSecretExpiresAt');
      },
      onCompleted: ({ rotateWebhookEndpointSecret: { signingSecret, previousSecretExpiresAt, userErrors } }) => {
        forgetAnsweredSecret(environment, 'rotateWebhookEndpointSecret', variables);
        if (!signingSecret) {
          fail(userErrors.length > 0 ? webhookUserErrorMessage(userErrors[0]) : 'Try again in a moment.');
          return;
        }
        onRegenerated({
          title: 'Secret Regenerated',
          webhookName: webhook.name,
          secret: signingSecret,
          note: previousSecretExpiresAt
            ? `The old secret keeps working until ${formatDateTime(previousSecretExpiresAt)}.`
            : 'The old secret no longer works.',
        });
      },
      onError: error => fail(webhookRequestErrorMessage(error)),
    });
  };

  return (
    <SimpleModal
      isOpen
      onClose={onClose}
      className="max-w-2xl"
      title="Regenerate Secret"
      contentClassName="flex flex-col gap-[var(--spacing-system-mf)]"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="button" onClick={regenerate} loading={isPending}>
            Regenerate Secret
          </Button>
        </>
      }
    >
      <p className="text-ods-text-primary text-h4">
        <span className="break-all font-semibold">{webhook.name}</span> gets a new signing secret. While the old one
        still works, every delivery is signed with both.
      </p>
      <div className="flex flex-col gap-[var(--spacing-system-xs)]">
        <Label variant="large" id={labelId}>
          Keep the old secret working
        </Label>
        <RadioGroupBlock
          aria-labelledby={labelId}
          variant="grouped"
          options={OVERLAPS}
          value={overlap}
          onValueChange={setOverlap}
          disabled={isPending}
        />
      </div>
    </SimpleModal>
  );
}
