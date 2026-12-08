import { EMPTY_VALUE } from '@/lib/empty-value';
import { toValidDate, viewerLocale } from '@/lib/format-date';

/**
 * Times on the audit event page are UTC (the list shows local time): the record is evidence, read the same by
 * everyone who opens or receives it. Written in the viewer's locale, with seconds, and always named "UTC".
 */
const utcDateTimeFmt = new Intl.DateTimeFormat(viewerLocale(), {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
});
const utcClockFmt = new Intl.DateTimeFormat(viewerLocale(), { timeStyle: 'medium', timeZone: 'UTC' });
const utcDayFmt = new Intl.DateTimeFormat(viewerLocale(), { dateStyle: 'medium', timeZone: 'UTC' });
/** The UTC calendar day of an instant, as a key (never shown). */
const utcDayKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC' });

/** "29 Oct 2026, 09:32:41 UTC" (en-GB), "Oct 29, 2026, 9:32:41 AM UTC" (en-US); "—" when there is no time. */
export function formatAuditUtcTime(instant: string | null | undefined): string {
  const date = toValidDate(instant);
  return date ? `${utcDateTimeFmt.format(date)} UTC` : EMPTY_VALUE;
}

/**
 * A chain row's time, in UTC like the page: the clock with seconds ("09:33:07"), and the day before it when the row is
 * on another UTC day than `reference` (the event that is open), so a chain that crossed midnight still reads in order.
 */
export function formatAuditChainTime(instant: string | null | undefined, reference?: string | null): string {
  const date = toValidDate(instant);
  if (!date) return EMPTY_VALUE;
  const referenceDate = toValidDate(reference);
  const sameDay = !referenceDate || utcDayKeyFmt.format(referenceDate) === utcDayKeyFmt.format(date);
  return sameDay ? utcClockFmt.format(date) : `${utcDayFmt.format(date)}, ${utcClockFmt.format(date)}`;
}
