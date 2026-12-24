'use client';

import { Label, TabSelector } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useId, useState } from 'react';
import { formatDate } from '@/lib/format-date';
import { API_KEY_LIFETIMES, type ApiKeyLifetime, expiryAfter } from '../utils/api-key-expiry';

interface ApiKeyExpiryPickerProps {
  value: ApiKeyLifetime;
  onChange: (value: ApiKeyLifetime) => void;
  disabled?: boolean;
}

/** How long a new key lives, with the day it ends. There is no "never": every key expires. */
export function ApiKeyExpiryPicker({ value, onChange, disabled }: ApiKeyExpiryPickerProps) {
  const labelId = useId();
  // The dialog mounts this when it opens, so the day is counted from then; what is sent is counted from the submit.
  const [openedAt] = useState(() => Date.now());

  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-[var(--spacing-system-xs)]">
      <Label variant="large" id={labelId}>
        Expires *
      </Label>
      <TabSelector
        value={value}
        onValueChange={id => onChange(id as ApiKeyLifetime)}
        items={API_KEY_LIFETIMES.map(({ id, label }) => ({ id, label }))}
        disabled={disabled}
      />
      <p aria-live="polite" className="text-ods-text-secondary text-h6">
        {`${formatDate(expiryAfter(value, openedAt))}. Every key expires; rotate before then.`}
      </p>
    </div>
  );
}
