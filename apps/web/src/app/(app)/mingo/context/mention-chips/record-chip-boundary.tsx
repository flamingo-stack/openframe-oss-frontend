'use client';

import { Component, type ReactNode, useState } from 'react';
import { recordChipFailure, recordChipRetry } from './record-chip-failures';

interface RecordChipBoundaryProps {
  /** The record's key in the failure record (`recordChipKey`). */
  recordKey: string;
  /** The `fetchKey` the chip read with: its failure counts once for every chip of the record that read with it. */
  fetchKey: number | undefined;
  fallback: ReactNode;
  children: ReactNode;
}

interface RecordChipBoundaryState {
  failed: boolean;
}

/**
 * A record chip's error boundary: shows the plain chip when the read fails, and writes the failure down so the chip's
 * next mount knows when to try again (`record-chip-failures`). The lib's `ErrorBoundary` has no hook for that. React
 * reports the caught error itself, once per failed read.
 */
class RecordChipBoundary extends Component<RecordChipBoundaryProps, RecordChipBoundaryState> {
  state: RecordChipBoundaryState = { failed: false };

  static getDerivedStateFromError(): RecordChipBoundaryState {
    return { failed: true };
  }

  componentDidCatch(): void {
    recordChipFailure(this.props.recordKey, this.props.fetchKey);
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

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
