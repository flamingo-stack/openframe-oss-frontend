'use client';

import { type ReactNode, useState } from 'react';
import { RecordChipBoundary } from './record-chip-boundary';
import { recordChipRetry } from './record-chip-failures';

interface RetryingRecordChipProps {
  /** The record's key (`recordChipKey`). Key the element by it too, so another record starts afresh. */
  recordKey: string;
  /** The plain chip: shown while the record waits to be read again, and when its read fails. */
  fallback: ReactNode;
  /** The chip that reads the record, with the `fetchKey` to read it with. */
  children: (fetchKey: number | undefined) => ReactNode;
}

/**
 * A record chip that reads its record again after a failed read. Whether it may, and with which `fetchKey`, is read
 * once, at mount: Relay keeps a failed read and throws it again for the same `fetchKey`, so a retry needs a new one.
 * While the record waits, the chip shows its fallback and reads nothing.
 */
export function RetryingRecordChip({ recordKey, fallback, children }: RetryingRecordChipProps) {
  const [retry] = useState(() => recordChipRetry(recordKey));
  if (retry.waiting) return fallback;
  return (
    <RecordChipBoundary recordKey={recordKey} fetchKey={retry.fetchKey} fallback={fallback}>
      {children(retry.fetchKey)}
    </RecordChipBoundary>
  );
}
