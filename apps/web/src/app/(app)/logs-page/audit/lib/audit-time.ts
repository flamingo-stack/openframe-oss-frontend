import { EMPTY_VALUE } from '@/lib/empty-value';
import {
  formatUtcDateTimeWithSeconds,
  formatUtcMediumDay,
  formatUtcTimeWithSeconds,
  isSameUtcDay,
  toValidDate,
} from '@/lib/format-date';

/*
 * Times on the audit event page are UTC (the list shows local time): the record is evidence, read the same by
 * everyone who opens or receives it. Written in the viewer's locale, with seconds, and always named "UTC".
 */

/** "29 Oct 2026, 09:32:41 UTC" (en-GB), "Oct 29, 2026, 9:32:41 AM UTC" (en-US); "—" when there is no time. */
export function formatAuditUtcTime(instant: string | null | undefined): string {
  const date = toValidDate(instant);
  return date ? `${formatUtcDateTimeWithSeconds(date)} UTC` : EMPTY_VALUE;
}

/**
 * A chain row's time, in UTC like the page: the clock with seconds ("09:33:07"), and the day before it when the row is
 * on another UTC day than `reference` (the event that is open), so a chain that crossed midnight still reads in order.
 */
export function formatAuditChainTime(instant: string | null | undefined, reference?: string | null): string {
  const date = toValidDate(instant);
  if (!date) return EMPTY_VALUE;
  const clock = formatUtcTimeWithSeconds(date);
  const sameDay = !toValidDate(reference) || isSameUtcDay(date, reference);
  return sameDay ? clock : `${formatUtcMediumDay(date)}, ${clock}`;
}
