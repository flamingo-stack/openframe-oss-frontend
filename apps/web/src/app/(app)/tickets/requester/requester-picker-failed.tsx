'use client';

import { SectionLoadError } from '@/app/components/shared';
import { RequesterPickedOnly } from './requester-picked-only';
import type { RequesterPickerProps } from './requester-picker-props';

/** The field when a read it needs failed: the person known so far, locked, with what failed and Retry under it. */
export function RequesterPickerFailed({
  message,
  onRetry,
  ...picker
}: RequesterPickerProps & { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
      <RequesterPickedOnly {...picker} />
      <SectionLoadError message={message} onRetry={onRetry} />
    </div>
  );
}
