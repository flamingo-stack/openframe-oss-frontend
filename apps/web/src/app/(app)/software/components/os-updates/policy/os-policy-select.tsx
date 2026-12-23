'use no memo';
'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type Control, Controller, useFormState } from 'react-hook-form';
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
  /** Words a stored value `options` does not offer (set by Mingo or the API): the list then offers it as well. */
  storedLabel?: (value: string) => string;
  disabled: boolean;
}

/** The options with the stored value among them, in its place by size. */
function withStoredOption(
  options: readonly OsPolicySelectOption[],
  stored: string | undefined,
  storedLabel: ((value: string) => string) | undefined,
): readonly OsPolicySelectOption[] {
  if (!stored || !storedLabel || options.some(option => option.value === stored)) return options;
  const next = options.findIndex(option => option.value.localeCompare(stored, 'en', { numeric: true }) > 0);
  const index = next === -1 ? options.length : next;
  return [...options.slice(0, index), { value: stored, label: storedLabel(stored) }, ...options.slice(index)];
}

/**
 * A policy field picked from a list: the design system's select bound to the form. Its error goes through the
 * trigger's `error`, which draws it under the field and ties it to the control for a screen reader.
 */
export function OsPolicySelect({ control, name, label, options: offered, storedLabel, disabled }: OsPolicySelectProps) {
  const { defaultValues } = useFormState({ control, name });
  const options = withStoredOption(offered, defaultValues?.[name], storedLabel);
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
