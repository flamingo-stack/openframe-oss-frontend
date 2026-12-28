import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_VALUE } from './empty-value';
import {
  formatAgeInDays,
  formatDate,
  formatDateTime,
  formatDateTimeInZone,
  formatDateTimeOnDevice,
  formatTime,
  formatTimeZone,
  formatUtcDateTimeWithSeconds,
  formatUtcDay,
  formatUtcMediumDay,
  formatUtcTimeWithSeconds,
  isSameUtcDay,
  toDateTimeLocalValue,
  viewerLocale,
  viewerTimeZone,
} from './format-date';

const SUMMER = '2026-06-26T11:22:00Z';
const WINTER = '2026-01-15T11:22:00Z';

describe('formatUtcDay', () => {
  it('dates an instant on the UTC calendar, written as formatDate writes that day', () => {
    expect(formatUtcDay('2026-10-28T23:30:00Z')).toBe(formatDate('2026-10-28'));
    expect(formatUtcDay('2026-10-29T00:30:00+01:00')).toBe(formatDate('2026-10-28'));
  });

  it('renders the empty mark when there is no instant', () => {
    expect(formatUtcDay(null)).toBe(EMPTY_VALUE);
  });
});

describe('the UTC clock with seconds', () => {
  // 00:30:05 in UTC+1 is 23:30:05 the day before on the UTC clock.
  const AT = '2026-10-29T00:30:05+01:00';

  it('writes the UTC day, its month named, and the UTC time with seconds', () => {
    const text = formatUtcDateTimeWithSeconds(AT);
    expect(text).toContain('2026');
    expect(text).toContain('28');
    expect(text).not.toContain('29');
    expect(text).toMatch(/\b(11|23):30:05\b/);
  });

  it('writes the time of day alone, and the day alone', () => {
    expect(formatUtcTimeWithSeconds(AT)).toMatch(/^(11|23):30:05\b/);
    expect(formatUtcMediumDay(AT)).toContain('28');
    expect(formatUtcMediumDay(AT)).not.toContain('29');
  });

  it('renders the empty mark when there is no instant', () => {
    expect(formatUtcDateTimeWithSeconds(null)).toBe(EMPTY_VALUE);
    expect(formatUtcTimeWithSeconds(undefined)).toBe(EMPTY_VALUE);
    expect(formatUtcMediumDay('')).toBe(EMPTY_VALUE);
  });
});

describe('isSameUtcDay', () => {
  it('compares the days on the UTC calendar, whatever offset the instants carry', () => {
    expect(isSameUtcDay('2026-10-29T00:30:00+01:00', '2026-10-28T12:00:00Z')).toBe(true);
    expect(isSameUtcDay('2026-10-28T23:59:59Z', '2026-10-29T00:00:00Z')).toBe(false);
  });

  it('is false when either instant is missing or unparseable', () => {
    expect(isSameUtcDay(null, '2026-10-28T12:00:00Z')).toBe(false);
    expect(isSameUtcDay('2026-10-28T12:00:00Z', 'not a date')).toBe(false);
  });
});

describe('formatTimeZone', () => {
  it('labels a zone with the offset it had at that moment, not a fixed one', () => {
    expect(formatTimeZone('Europe/Kyiv', SUMMER)).toBe('(UTC+03:00) Kyiv');
    expect(formatTimeZone('Europe/Kyiv', WINTER)).toBe('(UTC+02:00) Kyiv');
  });

  it('reads the city off the last segment of the id', () => {
    expect(formatTimeZone('America/Argentina/Buenos_Aires', SUMMER)).toBe('(UTC-03:00) Buenos Aires');
    expect(formatTimeZone('Asia/Kolkata', SUMMER)).toBe('(UTC+05:30) Kolkata');
  });

  it('spells a renamed city the current way, whichever id it arrives under', () => {
    expect(formatTimeZone('Europe/Kiev', SUMMER)).toBe('(UTC+03:00) Kyiv');
    expect(formatTimeZone('Asia/Calcutta', SUMMER)).toBe('(UTC+05:30) Kolkata');
  });

  it('shows the offset alone for the ids that name no place', () => {
    expect(formatTimeZone('UTC', SUMMER)).toBe('(UTC+00:00)');
    expect(formatTimeZone('Etc/GMT+5', SUMMER)).toBe('(UTC-05:00)');
  });

  it('is empty for a missing zone and for one the runtime does not know', () => {
    expect(formatTimeZone(null, SUMMER)).toBe(EMPTY_VALUE);
    expect(formatTimeZone('', SUMMER)).toBe(EMPTY_VALUE);
    expect(formatTimeZone('Mars/Olympus_Mons', SUMMER)).toBe(EMPTY_VALUE);
  });
});

describe('formatDateTimeInZone', () => {
  it("matches formatDateTime on the viewer's own zone", () => {
    expect(formatDateTimeInZone(SUMMER, viewerTimeZone())).toBe(formatDateTime(SUMMER));
  });

  it('reads the same instant on the clock of the zone it is given', () => {
    const tokyo = formatDateTimeInZone(SUMMER, 'Asia/Tokyo');
    const newYork = formatDateTimeInZone(SUMMER, 'America/New_York');
    expect(tokyo).not.toBe(newYork);
    expect(tokyo).toBe(formatDateTimeInZone('2026-06-26T20:22:00+09:00', 'Asia/Tokyo'));
  });

  it('is empty without an instant, without a zone, and for an unknown zone', () => {
    expect(formatDateTimeInZone(null, 'Asia/Tokyo')).toBe(EMPTY_VALUE);
    expect(formatDateTimeInZone(SUMMER, null)).toBe(EMPTY_VALUE);
    expect(formatDateTimeInZone(SUMMER, 'Mars/Olympus_Mons')).toBe(EMPTY_VALUE);
  });
});

describe('viewerLocale', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is the browser's first language, which is not always Intl's default", () => {
    vi.stubGlobal('navigator', { language: 'en-AU' });
    expect(viewerLocale()).toBe('en-AU');
    expect(formatDateTimeInZone(SUMMER, 'Australia/Sydney')).toBe(
      `${new Intl.DateTimeFormat('en-AU', { dateStyle: 'short', timeZone: 'Australia/Sydney' }).format(new Date(SUMMER))} ${new Intl.DateTimeFormat('en-AU', { timeStyle: 'short', timeZone: 'Australia/Sydney' }).format(new Date(SUMMER))}`,
    );
  });

  it('is undefined with no navigator and with an empty language', () => {
    vi.stubGlobal('navigator', undefined);
    expect(viewerLocale()).toBeUndefined();
    vi.stubGlobal('navigator', { language: '' });
    expect(viewerLocale()).toBeUndefined();
  });

  it('the module-level formatters were built with it', () => {
    const locale = viewerLocale();
    expect(formatDate(SUMMER)).toBe(new Intl.DateTimeFormat(locale, { dateStyle: 'short' }).format(new Date(SUMMER)));
    expect(formatTime(SUMMER)).toBe(new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(new Date(SUMMER)));
  });
});

describe('formatDateTimeOnDevice', () => {
  it("reads on the device's clock and names the zone after the time", () => {
    const zoneName = new Intl.DateTimeFormat(undefined, { timeZone: 'Australia/Sydney', timeZoneName: 'short' })
      .formatToParts(new Date(SUMMER))
      .find(part => part.type === 'timeZoneName')?.value;
    expect(zoneName).toBeTruthy();
    expect(formatDateTimeOnDevice(SUMMER, 'Australia/Sydney')).toBe(
      `${formatDateTimeInZone(SUMMER, 'Australia/Sydney')} ${zoneName}`,
    );
  });

  it("falls back to the viewer's clock, unlabelled, when the device zone is unknown", () => {
    expect(formatDateTimeOnDevice(SUMMER, null)).toBe(formatDateTime(SUMMER));
    expect(formatDateTimeOnDevice(SUMMER, '')).toBe(formatDateTime(SUMMER));
    expect(formatDateTimeOnDevice(SUMMER, 'Mars/Olympus_Mons')).toBe(formatDateTime(SUMMER));
  });

  it('is empty without an instant', () => {
    expect(formatDateTimeOnDevice(null, 'Australia/Sydney')).toBe(EMPTY_VALUE);
    expect(formatDateTimeOnDevice('junk', 'Australia/Sydney')).toBe(EMPTY_VALUE);
  });
});

describe('toDateTimeLocalValue', () => {
  it("is the viewer's wall clock in the datetime-local shape, not the UTC clock", () => {
    const date = new Date(SUMMER);
    const pad = (n: number) => String(n).padStart(2, '0');
    const expected = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
    expect(toDateTimeLocalValue(SUMMER)).toBe(expected);
    // The field parses its value as local time, so the pair round-trips.
    expect(new Date(toDateTimeLocalValue(SUMMER)).getTime()).toBe(Date.parse(SUMMER));
  });

  it('is empty for a missing or unparseable instant', () => {
    expect(toDateTimeLocalValue(null)).toBe('');
    expect(toDateTimeLocalValue('junk')).toBe('');
  });
});

describe('formatAgeInDays', () => {
  const NOW = Date.parse('2026-06-26T12:00:00Z');

  it('counts whole days to now', () => {
    expect(formatAgeInDays('2026-06-26T01:00:00Z', NOW)).toBe('Today');
    expect(formatAgeInDays('2026-06-25T11:00:00Z', NOW)).toBe('1 day');
    expect(formatAgeInDays('2026-06-17T12:00:00Z', NOW)).toBe('9 days');
  });

  it('reads a date after now as today', () => {
    expect(formatAgeInDays('2026-06-28T12:00:00Z', NOW)).toBe('Today');
  });

  it('is null without a date', () => {
    expect(formatAgeInDays(null, NOW)).toBeNull();
    expect(formatAgeInDays('not a date', NOW)).toBeNull();
  });
});
