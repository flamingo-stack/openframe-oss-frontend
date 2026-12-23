import { pluralize } from '@/lib/pluralize';

const UNITS = [
  { seconds: 86_400, noun: 'day' },
  { seconds: 3_600, noun: 'hour' },
  { seconds: 60, noun: 'minute' },
  { seconds: 1, noun: 'second' },
] as const;

/** A period in its largest units, two at most: "3 days", "1 hour 30 minutes". */
export function formatSeconds(total: number): string {
  let rest = Math.round(total);
  const parts: string[] = [];
  for (const { seconds, noun } of UNITS) {
    const count = Math.floor(rest / seconds);
    if (count === 0) continue;
    parts.push(pluralize(count, noun));
    rest -= count * seconds;
  }
  return parts.slice(0, 2).join(' ') || '0 seconds';
}
