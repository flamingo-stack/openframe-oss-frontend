import { formatTimeSpan } from '@/lib/format-time-span';

/** `Insight.interval` (seconds between runs of the detecting query) as "15 minutes" / "1 hour 30 minutes". */
export function formatInterval(seconds: number): string {
  return seconds <= 0 ? 'Manual' : formatTimeSpan(seconds);
}
