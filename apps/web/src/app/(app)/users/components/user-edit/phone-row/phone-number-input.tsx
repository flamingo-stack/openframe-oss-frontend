'use client';
'use no memo';

import { Input } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { Controller } from 'react-hook-form';
import { CONTACT_LIMITS } from '../contact-form';
import type { PhoneControlProps } from './use-phone-rows';

interface PhoneNumberInputProps extends PhoneControlProps {
  placeholder: string;
  /** What a read-only number says under it. */
  hint?: string;
}

/** One phone's number. */
export function PhoneNumberInput({ control, index, disabled, label, placeholder, hint }: PhoneNumberInputProps) {
  return (
    <Controller
      name={`phones.${index}.number`}
      control={control}
      render={({ field, fieldState: { error } }) => (
        <Input
          type="tel"
          label={label}
          labelVariant="large"
          aria-label={label ?? `Phone ${index + 1}`}
          placeholder={placeholder}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          disabled={disabled}
          maxLength={CONTACT_LIMITS.phone}
          invalid={!!error}
          error={error?.message ?? hint}
          errorVariant={error ? 'error' : 'muted'}
        />
      )}
    />
  );
}
