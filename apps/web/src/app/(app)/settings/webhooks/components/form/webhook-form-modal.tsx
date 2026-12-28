'use client';
'use no memo';

import { Button, Input, Label, RadioGroupBlock } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useId } from 'react';
import { Controller, useWatch } from 'react-hook-form';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import type { DeliveryFacts, IssuedSecret } from '../../utils/webhook-dialog';
import { WEBHOOK_LIMITS } from '../../utils/webhook-form';
import { webhookHost, type WebhookRow } from '../../utils/webhook-row';
import { webhookNotice } from '../../utils/webhook-status';
import { useWebhookForm } from './use-webhook-form';
import { WebhookEventTypesField } from './webhook-event-types-field';

interface WebhookFormModalProps {
  /** Absent: Add Webhook. */
  webhook?: WebhookRow;
  delivery?: DeliveryFacts;
  onClose: () => void;
  onCreated?: (issued: IssuedSecret) => void;
}

const EVENTS_OPTIONS = [
  { value: 'all', label: 'All events', description: 'Event types added later too' },
  { value: 'choose', label: 'Choose events' },
];

/** Add and Edit Webhook: the address, its name and which events it gets. */
export function WebhookFormModal({ webhook, delivery, onClose, onCreated }: WebhookFormModalProps) {
  const { form, isSaving, handleSave } = useWebhookForm({ webhook, onClose, onCreated });
  const { control } = form;
  const formId = useId();
  const eventsLabelId = useId();
  const url = useWatch({ control, name: 'url' });
  const eventsMode = useWatch({ control, name: 'eventsMode' });
  // Escape, the X and the backdrop too: a refusal would have no form to show it.
  const close = () => {
    if (!isSaving) onClose();
  };
  const notice = webhook ? webhookNotice(webhook, delivery?.autoDisableAfterSeconds) : null;

  return (
    <SimpleModal
      isOpen
      onClose={close}
      className="max-w-2xl"
      title={webhook ? 'Edit Webhook' : 'Add Webhook'}
      contentClassName=""
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={isSaving} loading={isSaving}>
            {webhook ? 'Save Webhook' : 'Add Webhook'}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        className="flex flex-col gap-[var(--spacing-system-lf)]"
        onSubmit={event => {
          event.preventDefault();
          handleSave();
        }}
      >
        {notice && <AttentionAlert {...notice} />}
        <Controller
          name="url"
          control={control}
          render={({ field, fieldState: { error } }) => (
            <Input
              label="URL"
              labelVariant="large"
              aria-label="URL"
              type="url"
              placeholder="https://"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              disabled={isSaving}
              required
              aria-invalid={!!error}
              invalid={!!error}
              error={error?.message}
            />
          )}
        />
        <Controller
          name="name"
          control={control}
          render={({ field, fieldState: { error } }) => (
            <Input
              label="Name"
              labelVariant="large"
              aria-label="Name"
              placeholder={webhookHost(url.trim()) || 'Filled in from the URL'}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              disabled={isSaving}
              maxLength={WEBHOOK_LIMITS.name}
              aria-invalid={!!error}
              invalid={!!error}
              error={error?.message}
            />
          )}
        />
        <div className="flex flex-col gap-[var(--spacing-system-xs)]">
          <Label variant="large" id={eventsLabelId}>
            Events
          </Label>
          <Controller
            name="eventsMode"
            control={control}
            render={({ field }) => (
              <RadioGroupBlock
                aria-labelledby={eventsLabelId}
                variant="grouped"
                options={EVENTS_OPTIONS}
                value={field.value}
                onValueChange={field.onChange}
                disabled={isSaving}
              />
            )}
          />
        </div>
        {eventsMode === 'choose' && <WebhookEventTypesField control={control} disabled={isSaving} />}
      </form>
    </SimpleModal>
  );
}
