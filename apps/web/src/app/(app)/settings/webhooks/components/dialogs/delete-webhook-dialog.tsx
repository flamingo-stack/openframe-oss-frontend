'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { deleteWebhookDialogMutation as DeleteMutationType } from '@/__generated__/deleteWebhookDialogMutation.graphql';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { webhookRequestErrorMessage, webhookUserErrorMessage } from '../../utils/webhook-errors';
import type { WebhookRow } from '../../utils/webhook-row';

const deleteMutation = graphql`
  mutation deleteWebhookDialogMutation($id: ID!) {
    deleteWebhookEndpoint(id: $id) {
      deletedId
      userErrors {
        code
        message
      }
    }
  }
`;

interface DeleteWebhookDialogProps {
  webhook: WebhookRow;
  onClose: () => void;
}

/** Confirms deleting a webhook. Its row leaves the list with the answer. */
export function DeleteWebhookDialog({ webhook, onClose }: DeleteWebhookDialogProps) {
  const { toast } = useToast();
  const [commit, isPending] = useMutation<DeleteMutationType>(deleteMutation);
  const fail = (description: string) => {
    toast({ title: 'Could not delete the webhook', description, variant: 'destructive' });
  };

  const confirm = () => {
    commit({
      variables: { id: webhook.id },
      updater: store => {
        const deletedId = store.getRootField('deleteWebhookEndpoint')?.getValue('deletedId');
        const root = store.getRoot();
        const listed = root.getLinkedRecords('webhookEndpoints');
        if (!deletedId || !listed) return;
        root.setLinkedRecords(
          listed.filter(endpoint => endpoint?.getDataID() !== deletedId),
          'webhookEndpoints',
        );
      },
      onCompleted: ({ deleteWebhookEndpoint: { userErrors } }) => {
        const [refusal] = userErrors;
        if (refusal) {
          fail(webhookUserErrorMessage(refusal));
          return;
        }
        toast({ title: 'Webhook Deleted', description: `${webhook.name} was deleted.`, variant: 'success' });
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
      title="Confirm Deleting"
      description={
        <>
          Are you sure you want to delete <span className="break-all font-semibold text-ods-error">{webhook.name}</span>
          ? It stops getting events, and its signing secret is lost. This cannot be undone.
        </>
      }
      confirmLabel="Delete Webhook"
      variant="destructive"
      isPending={isPending}
      onConfirm={confirm}
    />
  );
}
