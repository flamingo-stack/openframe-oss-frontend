'use client';

import { LoadError, NotFoundError } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import { isMissingRecord } from '@/lib/missing-record';
import { loadErrorProps } from '@/lib/query-state';

/** The one record a page is about: how to tell it is missing, and what to say then. */
export interface PageRecord {
  /** The record's own field in the answer, the alias when it has one (`scriptSchedule`); all of them when it varies. */
  field: string | readonly string[];
  /** "Schedule not found". */
  missing: string;
}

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
 * Whether a failed read is a record out of a limited person's reach: said as "not found", since for them it does not
 * exist. Everyone else keeps the page's own error, as does a limited person whose read failed for any other reason.
 */
export function useIsRecordMissing(): (error: unknown, record: PageRecord | undefined) => boolean {
  const limited = useCustomerLimit() === 'limited';
  return (error, record) => limited && record !== undefined && isMissingRecord(error, record.field);
}

/**
 * The error card of a page about one record: "… not found" when it is out of the person's reach, else `LoadError` with
 * its Retry. A page about no one record always gets the second.
 */
export function RecordLoadError({ record, error, ...failure }: RecordLoadErrorProps) {
  if (!record || failure.isOffline) return <PlainLoadError {...failure} />;
  return <MissingOrLoadError record={record} error={error} {...failure} />;
}

type PlainLoadErrorProps = Omit<RecordLoadErrorProps, 'record' | 'error'>;

function PlainLoadError({ isOffline, message, onRetry }: PlainLoadErrorProps) {
  return <LoadError {...loadErrorProps(isOffline, message, onRetry)} />;
}

function MissingOrLoadError({
  record,
  error,
  ...failure
}: PlainLoadErrorProps & { record: PageRecord; error: unknown }) {
  const isMissing = useIsRecordMissing();
  return isMissing(error, record) ? <NotFoundError message={record.missing} /> : <PlainLoadError {...failure} />;
}
