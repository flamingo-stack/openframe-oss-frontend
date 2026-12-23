import { formatDuration } from '@/lib/format-duration';

/** A delivery period in its two largest units, days at most, as the settings are typed: "7 days", "1 hour 30 minutes". */
export function formatSeconds(total: number): string {
  return formatDuration(total, { largest: 'day', maxUnits: 2 });
}
