'use client';
'use no memo';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { graphql, useMutation, useRelayEnvironment } from 'react-relay';
import type { useWebhookFormCreateMutation as CreateMutationType } from '@/__generated__/useWebhookFormCreateMutation.graphql';
import type { useWebhookFormUpdateMutation as UpdateMutationType } from '@/__generated__/useWebhookFormUpdateMutation.graphql';
import { useGuardedSubmit } from '@/lib/form-save';
import { scrollToFirstInvalidField } from '@/lib/scroll-to-first-invalid-field';
import { forgetAnsweredSecret } from '../../utils/forget-secret';
import type { IssuedSecret } from '../../utils/webhook-dialog';
import { webhookRequestErrorMessage, type WebhookUserError, webhookUserErrorMessage } from '../../utils/webhook-errors';
import {
  toWebhookInput,
  WEBHOOK_FORM_FIELDS,
  type WebhookFormData,
  webhookFormSchema,
  webhookFormValues,
} from '../../utils/webhook-form';
import type { WebhookRow } from '../../utils/webhook-row';

const createMutation = graphql`
  mutation useWebhookFormCreateMutation($input: WebhookEndpointInput!) {
    createWebhookEndpoint(input: $input) {
      endpoint {
        ...webhookRow_endpoint
      }
      signingSecret
      userErrors {
        code
        message
        field
      }
    }
  }
`;

const updateMutation = graphql`
  mutation useWebhookFormUpdateMutation($id: ID!, $input: WebhookEndpointInput!) {
    updateWebhookEndpoint(id: $id, input: $input) {
      endpoint {
        ...webhookRow_endpoint
      }
      userErrors {
        code
        message
        field
      }
    }
  }
`;

interface UseWebhookFormArgs {
  /** Absent: a new webhook. */
  webhook?: WebhookRow;
  onClose: () => void;
  onCreated?: (issued: IssuedSecret) => void;
}

/** The Add and Edit Webhook form. A new webhook's secret goes to `onCreated`; an edit closes the window. */
export function useWebhookForm({ webhook, onClose, onCreated }: UseWebhookFormArgs) {
  const { toast } = useToast();
  const environment = useRelayEnvironment();
  const [commitCreate, isCreating] = useMutation<CreateMutationType>(createMutation);
  const [commitUpdate, isUpdating] = useMutation<UpdateMutationType>(updateMutation);
  const submit = useGuardedSubmit();
  const form = useForm<WebhookFormData>({
    resolver: zodResolver(webhookFormSchema),
    defaultValues: webhookFormValues(webhook),
    // The address is checked once the field is left: every address is wrong while it is typed.
    mode: 'onTouched',
  });
  const failTitle = webhook ? 'Could not save the webhook' : 'Could not add the webhook';

  const fail = (description: string) => {
    toast({ title: failTitle, description, variant: 'destructive' });
  };

  /** Each refusal at its field; one that names no field in a toast. */
  const refuse = (errors: readonly WebhookUserError[]) => {
    let placed = false;
    for (const error of errors) {
      const field = error.field ? WEBHOOK_FORM_FIELDS[error.field] : undefined;
      const message = webhookUserErrorMessage(error);
      if (field) {
        form.setError(field, { type: 'server', message });
        placed = true;
      } else fail(message);
    }
    if (placed) scrollToFirstInvalidField();
  };

  const create = (values: WebhookFormData, reveal: (issued: IssuedSecret) => void) => {
    const variables = { input: toWebhookInput(values) };
    commitCreate({
      variables,
      // The list is read whole and has no connection: the new webhook joins its end, where the API lists it.
      updater: store => {
        const endpoint = store.getRootField('createWebhookEndpoint')?.getLinkedRecord('endpoint');
        const root = store.getRoot();
        const listed = root.getLinkedRecords('webhookEndpoints');
        if (endpoint && listed) root.setLinkedRecords([...listed, endpoint], 'webhookEndpoints');
      },
      onCompleted: ({ createWebhookEndpoint: { signingSecret, userErrors } }) => {
        forgetAnsweredSecret(environment, 'createWebhookEndpoint', variables);
        if (userErrors.length > 0) {
          refuse(userErrors);
          return;
        }
        if (!signingSecret) {
          onClose();
          return;
        }
        reveal({ title: 'Webhook Added', webhookName: variables.input.description, secret: signingSecret });
      },
      onError: error => fail(webhookRequestErrorMessage(error)),
    });
  };

  const update = (id: string, values: WebhookFormData) => {
    const input = toWebhookInput(values);
    commitUpdate({
      variables: { id, input },
      onCompleted: ({ updateWebhookEndpoint: { userErrors } }) => {
        if (userErrors.length > 0) {
          refuse(userErrors);
          return;
        }
        toast({ title: 'Webhook Saved', description: `${input.description} was saved.`, variant: 'success' });
        onClose();
      },
      onError: error => fail(webhookRequestErrorMessage(error)),
    });
  };

  const handleSave = () =>
    submit<WebhookFormData>(
      failTitle,
      (pass, refuseForm) => void form.handleSubmit(pass, refuseForm)(),
      values => {
        if (webhook) update(webhook.id, values);
        else create(values, issued => (onCreated ?? onClose)(issued));
      },
    );

  return { form, isSaving: isCreating || isUpdating, handleSave };
}
