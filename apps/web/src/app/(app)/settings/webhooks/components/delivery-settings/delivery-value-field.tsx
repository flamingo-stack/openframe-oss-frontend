'use client';
'use no memo';

import { Input } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useId } from 'react';
import { type Control, Controller } from 'react-hook-form';
import {
  type DeliveryField,
  type DeliverySettings,
  knownDefault,
  toFieldText,
} from '../../utils/delivery-settings-fields';
import { boundsText, type DeliveryFormData } from '../../utils/delivery-settings-form';

interface DeliveryValueFieldProps {
  field: DeliveryField;
  control: Control<DeliveryFormData>;
  settings: DeliverySettings;
  disabled: boolean;
}

/** One value of the settings, with its unit, bounds and default. */
export function DeliveryValueField({ field, control, settings, disabled }: DeliveryValueFieldProps) {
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
