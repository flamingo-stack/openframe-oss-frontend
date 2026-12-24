import { describe, expect, it } from 'vitest';
import { expiryAfter, expiryProblem, regenerateNeedsExpiry } from './api-key-expiry';

const NOW = Date.parse('2027-03-01T10:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(NOW + days * DAY).toISOString();

describe('expiryAfter', () => {
  it('counts whole days from the moment given, a year being 365 of them', () => {
    expect(expiryAfter('30', NOW)).toBe('2027-03-31T10:00:00.000Z');
    expect(expiryAfter('90', NOW)).toBe(inDays(90));
    expect(expiryAfter('180', NOW)).toBe(inDays(180));
    // Over 29 February 2028 a calendar year is 366 days, the backend's whole limit.
    expect(expiryAfter('365', NOW)).toBe('2028-02-29T10:00:00.000Z');
  });
});

describe('regenerateNeedsExpiry', () => {
  const needs = (key: Parameters<typeof regenerateNeedsExpiry>[0], rolesOn: boolean) =>
    regenerateNeedsExpiry(key, { rolesOn, now: NOW });

  it('an expired key always does, with roles off too', () => {
    expect(needs({ expiresAt: inDays(-1), disabledReason: 'EXPIRED' }, false)).toBe(true);
    expect(needs({ expiresAt: inDays(-1), disabledReason: 'EXPIRED' }, true)).toBe(true);
  });

  it('with roles on: a key that never expires, or lives longer than a year from now', () => {
    expect(needs({ expiresAt: null }, true)).toBe(true);
    expect(needs({ expiresAt: inDays(366) }, true)).toBe(false);
    expect(needs({ expiresAt: new Date(NOW + 366 * DAY + 1).toISOString() }, true)).toBe(true);
    expect(needs({ expiresAt: inDays(20) }, true)).toBe(false);
  });

  it('with roles off an active key keeps whatever it has', () => {
    expect(needs({ expiresAt: null }, false)).toBe(false);
    expect(needs({ expiresAt: inDays(1000) }, false)).toBe(false);
  });
});

describe('expiryProblem', () => {
  /** What the date field holds: the viewer's own clock, no zone. */
  const typed = (days: number) => {
    const at = new Date(NOW + days * DAY);
    const two = (n: number) => String(n).padStart(2, '0');
    return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}T${two(at.getHours())}:${two(at.getMinutes())}`;
  };

  it('refuses no date and a date already past, whichever way roles are', () => {
    for (const rolesOn of [true, false]) {
      expect(expiryProblem('', { rolesOn, now: NOW })).toBe('Pick a date: an expiry cannot be removed');
      expect(expiryProblem(typed(0), { rolesOn, now: NOW })).toBe('The expiry must be in the future');
      expect(expiryProblem(typed(-3), { rolesOn, now: NOW })).toBe('The expiry must be in the future');
      expect(expiryProblem(typed(30), { rolesOn, now: NOW })).toBeNull();
    }
  });

  it('caps it at a year with roles on only', () => {
    expect(expiryProblem(typed(366), { rolesOn: true, now: NOW })).toBeNull();
    expect(expiryProblem(typed(367), { rolesOn: true, now: NOW })).toBe('An API key lives at most a year');
    expect(expiryProblem(typed(367), { rolesOn: false, now: NOW })).toBeNull();
  });
});
