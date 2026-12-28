'use client';

import { LoadError } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { PageRecord } from '@/app/hooks/use-is-record-missing';
import { loadErrorProps } from '@/lib/query-state';
import { MissingOrLoadError } from './missing-or-load-error';

export interface RecordLoadErrorProps {
  /** What the read failed with. */
  error: unknown;
  isOffline: boolean;
  /** Without it, any failure is one: the page is not about one record. */
  record?: PageRecord;
  message: string;
  onRetry?: () => void;
}

/**
 * The error card of a page about one record: "… not found" when it is out of the person's reach, else `LoadError` with
 * its Retry. A page about no one record always gets the second, and so does an offline one.
 *
 * Asks nothing itself: every `ContentErrorBoundary` draws this card, and one that failed must not need the session to
 * say so. Only `MissingOrLoadError` reads who the person is.
 */
export function RecordLoadError({ record, error, isOffline, message, onRetry }: RecordLoadErrorProps) {
  if (record && !isOffline) {
    return <MissingOrLoadError record={record} error={error} message={message} onRetry={onRetry} />;
  }
  return <LoadError {...loadErrorProps(isOffline, message, onRetry)} />;
}
