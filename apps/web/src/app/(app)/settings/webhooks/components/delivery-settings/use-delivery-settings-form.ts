'use client';
'use no memo';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { graphql, useMutation } from 'react-relay';
import type { useDeliverySettingsFormMutation as SaveMutationType } from '@/__generated__/useDeliverySettingsFormMutation.graphql';
import { invalidSubmitHandler } from '@/lib/form-save';
import { scrollToFirstInvalidField } from '@/lib/scroll-to-first-invalid-field';
import { DELIVERY_FIELDS, type DeliverySettings } from '../../utils/delivery-settings-fields';
import {
  type DeliveryFormData,
  deliveryFormSchema,
  deliveryFormValues,
  toDeliveryOverrides,
} from '../../utils/delivery-settings-form';
import { webhookRequestErrorMessage, webhookUserErrorMessage } from '../../utils/webhook-errors';

const saveMutation = graphql`
  mutation useDeliverySettingsFormMutation($input: WebhookSettingsInput!) {
    updateWebhookSettings(input: $input) {
      settings {
        ...deliverySettingsFields_settings
      }
      userErrors {
        code
        message
        field
      }
    }
  }
`;

const SAVE_FAILED = 'Could not save the settings';

interface UseDeliverySettingsFormArgs {
  settings: DeliverySettings;
  onSaving: (saving: boolean) => void;
  onSaved: () => void;
}

/** The delivery settings' form. A save replaces every value, so it always sends them all. */
export function useDeliverySettingsForm({ settings, onSaving, onSaved }: UseDeliverySettingsFormArgs) {
  const { toast } = useToast();
  const [commit, isSaving] = useMutation<SaveMutationType>(saveMutation);
  const form = useForm<DeliveryFormData>({
    resolver: zodResolver(deliveryFormSchema(settings)),
    defaultValues: deliveryFormValues(settings),
    mode: 'onTouched',
  });
  const fail = (description: string) => {
    toast({ title: SAVE_FAILED, description, variant: 'destructive' });
  };

  const save = ({ enabled, values }: DeliveryFormData) => {
    if (isSaving) return;
    onSaving(true);
    commit({
      variables: { input: { enabled, ...toDeliveryOverrides(values, settings) } },
      // The settings have no id: the answer takes the place of the ones the pages read.
      updater: store => {
        const answer = store.getRootField('updateWebhookSettings')?.getLinkedRecord('settings');
        if (answer) store.getRoot().setLinkedRecord(answer, 'webhookSettings');
      },
      onCompleted: ({ updateWebhookSettings: { userErrors } }) => {
        onSaving(false);
        if (userErrors.length === 0) {
          toast({ title: 'Delivery Settings Saved', description: 'They apply to every webhook.', variant: 'success' });
          onSaved();
          return;
        }
        for (const error of userErrors) {
          const field = DELIVERY_FIELDS.find(candidate => candidate.name === error.field);
          if (field) form.setError(`values.${field.name}`, { type: 'server', message: webhookUserErrorMessage(error) });
          else fail(webhookUserErrorMessage(error));
        }
        scrollToFirstInvalidField();
      },
      onError: error => {
        onSaving(false);
        fail(webhookRequestErrorMessage(error));
      },
    });
  };

  const handleSubmit = form.handleSubmit(save, errors => invalidSubmitHandler(toast, SAVE_FAILED, errors));
  return { form, isSaving, handleSubmit };
}
