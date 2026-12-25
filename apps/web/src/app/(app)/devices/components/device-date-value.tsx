import type { ReactNode } from 'react';
import { formatDate, formatTimeWithSeconds, toValidDate } from '@/lib/format-date';

/** A moment as the device card writes it: the day, then the time in the secondary tone. Null when there is none. */
export function formatDateWithTime(iso: string | null | undefined): ReactNode {
  const date = toValidDate(iso);
  if (!date) return null;
  return (
    <>
      {formatDate(date)} <span className="text-ods-text-secondary">{formatTimeWithSeconds(date)}</span>
    </>
  );
}
