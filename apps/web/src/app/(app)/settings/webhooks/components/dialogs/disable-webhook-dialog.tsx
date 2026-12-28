'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { disableWebhookDialogMutation as DisableMutationType } from '@/__generated__/disableWebhookDialogMutation.graphql';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { webhookRequestErrorMessage, webhookUserErrorMessage } from '../../utils/webhook-errors';
import type { WebhookRow } from '../../utils/webhook-row';

const disableMutation = graphql`
  mutation disableWebhookDialogMutation($id: ID!) {
    disableWebhookEndpoint(id: $id) {
      endpoint {
        ...webhookRow_endpoint
      }
      userErrors {
        code
        message
      }
    }
  }
`;

interface DisableWebhookDialogProps {
  webhook: WebhookRow;
  onClose: () => void;
}

/** Confirms disabling a webhook: it gets no events until a person enables it. */
export function DisableWebhookDialog({ webhook, onClose }: DisableWebhookDialogProps) {
  const { toast } = useToast();
  const [commit, isPending] = useMutation<DisableMutationType>(disableMutation);
  const fail = (description: string) => {
    toast({ title: 'Could not disable the webhook', description, variant: 'destructive' });
  };

  const confirm = () => {
    commit({
      variables: { id: webhook.id },
      onCompleted: ({ disableWebhookEndpoint: { userErrors } }) => {
        const [refusal] = userErrors;
        if (refusal) {
          fail(webhookUserErrorMessage(refusal));
          return;
        }
        toast({
          title: 'Webhook Disabled',
          description: `${webhook.name} gets no events until you enable it.`,
          variant: 'success',
        });
        onClose();
      },
      onError: error => fail(webhookRequestErrorMessage(error)),
    });
  };

  return (
    <ConfirmDialog
      open
      onOpenChange={open => {
        if (!open && !isPending) onClose();
      }}
      title="Confirm Disabling"
      description={
        <>
          Are you sure you want to disable{' '}
          <span className="break-all font-semibold text-ods-error">{webhook.name}</span>? It gets no events until you
          enable it again.
        </>
      }
      confirmLabel="Disable Webhook"
      variant="destructive"
      isPending={isPending}
      onConfirm={confirm}
    />
  );
}
