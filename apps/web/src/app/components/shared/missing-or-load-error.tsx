'use client';

import { LoadError, NotFoundError } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type PageRecord, useIsRecordMissing } from '@/app/hooks/use-is-record-missing';

interface MissingOrLoadErrorProps {
  record: PageRecord;
  error: unknown;
  message: string;
  onRetry?: () => void;
}

/** A record that did not load: "… not found" when it is out of a limited person's reach, else the error with its Retry. */
export function MissingOrLoadError({ record, error, message, onRetry }: MissingOrLoadErrorProps) {
  const isMissing = useIsRecordMissing();
  return isMissing(error, record) ? (
    <NotFoundError message={record.missing} />
  ) : (
    <LoadError message={message} onRetry={onRetry} />
  );
}
