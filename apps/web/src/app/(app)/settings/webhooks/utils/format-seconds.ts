import { formatTimeSpan } from '@/lib/format-time-span';

/** A delivery period in its two largest units, days at most, as the settings are typed: "7 days", "1 hour 30 minutes". */
export function formatSeconds(total: number): string {
  return formatTimeSpan(total, { largest: 'day', maxUnits: 2 });
}
