'use client';

import { Input, Label } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type React from 'react';
import { useId } from 'react';

interface ApiKeyExpiryDateFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** An expiry a key already has can be moved, never taken off. */
  optional: boolean;
  error: string | null;
}

/** Any moment, or none: an existing key's expiry, and a new key's while roles are off. */
export function ApiKeyExpiryDateField({ value, onChange, optional, error }: ApiKeyExpiryDateFieldProps) {
  const id = useId();
  return (
    // An error is drawn below the field, outside its box: the scrolling body would cut it off without this room.
    <div className={cn('space-y-2', !optional && 'pb-[var(--spacing-system-lf)]')}>
      <Label variant="large" htmlFor={id}>
        {optional ? 'Expiration Date (Optional)' : 'Expiration Date'}
      </Label>
      <Input
        id={id}
        type="datetime-local"
        placeholder="Select Expiration Date"
        value={value}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
        error={error ?? undefined}
        className="bg-ods-card"
      />
    </div>
  );
}
