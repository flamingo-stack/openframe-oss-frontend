'use no memo';
'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type Control, Controller } from 'react-hook-form';
import type { OsPolicyFormValues } from './os-policy-schema';

export interface OsPolicySelectOption {
  value: string;
  label: string;
  description?: string;
}

/** The form's fields that are one pick of a list. */
type SelectField = 'restartDeadline' | 'countdown' | 'fromTime' | 'toTime' | 'severity' | 'osProductType';

interface OsPolicySelectProps {
  control: Control<OsPolicyFormValues>;
  name: SelectField;
  label: string;
  options: readonly OsPolicySelectOption[];
  disabled: boolean;
}

/**
 * A policy field picked from a list: the design system's select bound to the form. Its error goes through the
 * trigger's `error`, which draws it under the field and ties it to the control for a screen reader.
 */
export function OsPolicySelect({ control, name, label, options, disabled }: OsPolicySelectProps) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Select value={field.value} onValueChange={field.onChange} disabled={disabled}>
          <SelectTrigger
            label={label}
            labelVariant="large"
            invalid={Boolean(fieldState.error)}
            error={fieldState.error?.message}
          >
            <SelectValue>{options.find(option => option.value === field.value)?.label}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {options.map(option => (
              <SelectItem key={option.value} value={option.value} description={option.description}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );
}
