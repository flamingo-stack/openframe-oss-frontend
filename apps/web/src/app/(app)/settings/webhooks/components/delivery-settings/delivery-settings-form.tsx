'use client';
'use no memo';

import { Input, Switch } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useId } from 'react';
import { type Control, Controller, useWatch } from 'react-hook-form';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import {
  DELIVERY_SECTIONS,
  type DeliveryField,
  type DeliverySettings,
  knownDefault,
  toFieldText,
} from '../../utils/delivery-settings-fields';
import { boundsText, type DeliveryFormData } from '../../utils/delivery-settings-form';
import { formatSeconds } from '../../utils/format-seconds';
import { DeliverySection } from './delivery-section';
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
      <button type="submit" hidden disabled={isSaving} />
    </form>
  );
}

interface DeliveryValueFieldProps {
  field: DeliveryField;
  control: Control<DeliveryFormData>;
  settings: DeliverySettings;
  disabled: boolean;
}

function DeliveryValueField({ field, control, settings, disabled }: DeliveryValueFieldProps) {
  const fallback = knownDefault(field, settings);
  const { unit } = field;
  const hintId = useId();
  return (
    <Controller
      name={`values.${field.name}`}
      control={control}
      render={({ field: input, fieldState: { error } }) => (
        <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
          <Input
            label={field.label}
            labelVariant="large"
            aria-label={field.label}
            aria-describedby={hintId}
            aria-invalid={!!error}
            inputMode="decimal"
            placeholder={fallback === null ? 'Default' : `Default: ${toFieldText(field, fallback)}`}
            value={input.value}
            onChange={input.onChange}
            onBlur={input.onBlur}
            disabled={disabled}
            endAdornment={
              unit.kind === 'period' && <span className="text-ods-text-secondary text-h6">{unit.noun}</span>
            }
            invalid={!!error}
            error={error?.message}
          />
          {/* The field's own message is one line laid over this place, so an error takes the hint's and nothing moves. */}
          <p id={hintId} className={cn('text-ods-text-secondary text-h6', error && 'invisible')}>
            {field.description}. {boundsText(field, settings)}
          </p>
        </div>
      )}
    />
  );
}
