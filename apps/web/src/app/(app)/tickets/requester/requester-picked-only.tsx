'use client';

import { Autocomplete } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { noop } from '@/app/components/shared';
import { REQUESTER_LABEL, type RequesterPickerProps, requesterPlaceholder } from './requester-picker-props';

/** The field with no list: the picked person only. Drawn while the list loads, and when it could not be read. */
export function RequesterPickedOnly({ organizationId, value, error }: RequesterPickerProps) {
  return (
    <Autocomplete
      label={REQUESTER_LABEL}
      labelVariant="large"
      options={value ? [value] : []}
      value={value?.value ?? null}
      onChange={noop}
      placeholder={requesterPlaceholder(organizationId)}
      error={error}
      invalid={!!error}
      disabled
    />
  );
}
