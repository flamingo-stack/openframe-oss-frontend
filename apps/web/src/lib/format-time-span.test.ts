import { describe, expect, it } from 'vitest';
import { formatTimeSpan } from './format-time-span';

describe('formatTimeSpan', () => {
  it.each([
    [900, '15 minutes'],
    [5_400, '1 hour 30 minutes'],
    [604_800, '1 week'],
    [694_861, '1 week 1 day 1 hour 1 minute 1 second'],
    [0, '0 seconds'],
  ])('%i is %s', (seconds, text) => {
    expect(formatTimeSpan(seconds)).toBe(text);
  });

  it('counts weeks in days and names only the largest units when told to', () => {
    expect(formatTimeSpan(1_213_261, { largest: 'day', maxUnits: 2 })).toBe('14 days 1 hour');
  });
});
