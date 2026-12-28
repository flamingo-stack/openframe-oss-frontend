'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useEnableWebhookMutation as EnableMutationType } from '@/__generated__/useEnableWebhookMutation.graphql';
import { webhookRequestErrorMessage, webhookUserErrorMessage } from '../utils/webhook-errors';
import type { WebhookRow } from '../utils/webhook-row';

const enableMutation = graphql`
  mutation useEnableWebhookMutation($id: ID!) {
    enableWebhookEndpoint(id: $id) {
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

/** Turns a webhook on again, whoever turned it off. The API forgets its failures, so it starts as Active. */
export function useEnableWebhook(): (webhook: WebhookRow) => void {
  const { toast } = useToast();
  const [commit] = useMutation<EnableMutationType>(enableMutation);
  const fail = (description: string) => {
    toast({ title: 'Could not enable the webhook', description, variant: 'destructive' });
  };

  return webhook =>
    commit({
      variables: { id: webhook.id },
      onCompleted: ({ enableWebhookEndpoint: { userErrors } }) => {
        const [refusal] = userErrors;
        if (refusal) {
          fail(webhookUserErrorMessage(refusal));
          return;
        }
        toast({ title: 'Webhook Enabled', description: `${webhook.name} gets events again.`, variant: 'success' });
      },
      onError: error => fail(webhookRequestErrorMessage(error)),
    });
}
