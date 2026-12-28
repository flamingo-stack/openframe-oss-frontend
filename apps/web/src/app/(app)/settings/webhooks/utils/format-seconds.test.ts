import { describe, expect, it } from 'vitest';
import { formatSeconds } from './format-seconds';

describe('formatSeconds', () => {
  it.each([
    [1, '1 second'],
    [90, '1 minute 30 seconds'],
    [43_200, '12 hours'],
    [259_200, '3 days'],
    [90_061, '1 day 1 hour'],
    [0, '0 seconds'],
  ])('%i is %s', (seconds, text) => {
    expect(formatSeconds(seconds)).toBe(text);
  });
});
