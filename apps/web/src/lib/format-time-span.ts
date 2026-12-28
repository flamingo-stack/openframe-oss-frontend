import { pluralize } from './pluralize';

const UNITS = [
  { noun: 'week', seconds: 604_800 },
  { noun: 'day', seconds: 86_400 },
  { noun: 'hour', seconds: 3_600 },
  { noun: 'minute', seconds: 60 },
  { noun: 'second', seconds: 1 },
] as const;

interface FormatTimeSpanOptions {
  /** `day` counts a week as "7 days", for a value that is typed in days. */
  largest?: 'week' | 'day';
  /** How many units are named, from the largest; all of them when absent. */
  maxUnits?: number;
}

/**
 * A length of time as "15 minutes" / "1 hour 30 minutes". Fixed units on purpose: date-fns' calendar math would make
 * a length depend on the month and DST.
 * Not the core lib's `formatDuration`: that one has no days or weeks and writes "1 minutes".
 */
export function formatTimeSpan(total: number, { largest = 'week', maxUnits }: FormatTimeSpanOptions = {}): string {
  let rest = Math.round(total);
  const parts: string[] = [];
  for (const { noun, seconds } of largest === 'day' ? UNITS.slice(1) : UNITS) {
    const count = Math.floor(rest / seconds);
    if (count <= 0) continue;
    parts.push(pluralize(count, noun));
    rest -= count * seconds;
  }
  return parts.slice(0, maxUnits).join(' ') || '0 seconds';
}
