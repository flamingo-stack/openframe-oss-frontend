'use client';
'use no memo';

import { Button, Switch } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useId } from 'react';
import { Controller, useWatch } from 'react-hook-form';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { DELIVERY_SECTIONS, type DeliverySettings } from '../../utils/delivery-settings-fields';
import { formatSeconds } from '../../utils/format-seconds';
import { DeliverySection } from './delivery-section';
import { DeliveryValueField } from './delivery-value-field';
import { useDeliverySettingsForm } from './use-delivery-settings-form';

interface DeliverySettingsFormProps {
  /** The title bar's Save submits the form by it. */
  id: string;
  settings: DeliverySettings;
  onSaving: (saving: boolean) => void;
  onSaved: () => void;
}

/** Edit Settings: the delivery switch and every value with its bounds; an empty field is the default. */
export function DeliverySettingsForm({ id, settings, onSaving, onSaved }: DeliverySettingsFormProps) {
  const { form, isSaving, handleSubmit } = useDeliverySettingsForm({ settings, onSaving, onSaved });
  const { control } = form;
  const switchId = useId();
  const enabled = useWatch({ control, name: 'enabled' });
  const expiry = settings.effective.deadlineSeconds;

  return (
    <form
      id={id}
      noValidate
      onSubmit={event => void handleSubmit(event)}
      className="flex flex-col gap-[var(--spacing-system-l)]"
    >
      <section className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-l)]">
        <div className="flex items-start gap-[var(--spacing-system-s)]">
          <Controller
            name="enabled"
            control={control}
            render={({ field }) => (
              <Switch id={switchId} checked={field.value} onCheckedChange={field.onChange} disabled={isSaving} />
            )}
          />
          <label htmlFor={switchId} className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
            <span className="text-ods-text-primary text-h4">Deliver events</span>
            <span className="text-ods-text-secondary text-h6">Sends events to every enabled webhook.</span>
          </label>
        </div>
        {!enabled && (
          <AttentionAlert
            variant="warning"
            title="Events wait while delivery is off"
            description={`They are sent once you turn it on again, but each one still expires${
              expiry === null ? '' : ` ${formatSeconds(expiry)}`
            } after it happened.`}
          />
        )}
      </section>
      {DELIVERY_SECTIONS.map(({ title, description, fields }) => (
        <DeliverySection key={title} title={title} description={description}>
          {fields.map(field => (
            <DeliveryValueField
              key={field.name}
              field={field}
              control={control}
              settings={settings}
              disabled={isSaving}
            />
          ))}
        </DeliverySection>
      ))}
      {/* Enter in a field saves: a form with several fields submits on it only through a submit button. */}
      <Button type="submit" className="hidden" disabled={isSaving}>
        Save Settings
      </Button>
    </form>
  );
}
