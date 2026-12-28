'use client';

import { isMissingRecord } from '@/lib/missing-record';
import { useCustomerLimit } from './use-customer-limit';

/** The one record a page is about: how to tell it is missing, and what to say then. */
export interface PageRecord {
  /** The record's own field in the answer, the alias when it has one (`scriptSchedule`); all of them when it varies. */
  field: string | readonly string[];
  /** "Schedule not found". */
  missing: string;
}

/**
 * Whether a failed read is a record out of a limited person's reach: said as "not found", since for them it does not
 * exist. Everyone else keeps the page's own error, as does a limited person whose read failed for any other reason.
 */
export function useIsRecordMissing(): (error: unknown, record: PageRecord | undefined) => boolean {
  const limited = useCustomerLimit() === 'limited';
  return (error, record) => limited && record !== undefined && isMissingRecord(error, record.field);
}
