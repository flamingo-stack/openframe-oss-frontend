// Apart from `device-log-time.test.ts`, which moves the time zone after `formatDate` has taken it.
import { describe, expect, it } from 'vitest';
import { formatDate } from '@/lib/format-date';
import { deviceLogRangeBounds, deviceLogWindow } from './device-log-time';

describe('deviceLogWindow', () => {
  const anchor = Date.parse('2026-09-21T12:00:00.000Z');
  const custom = (from: Date | undefined, to?: Date) =>
    deviceLogWindow('custom', deviceLogRangeBounds('custom', { from, to }, anchor));
  const day = (date: number) => formatDate(new Date(2026, 8, date));

  it('names a preset', () => {
    expect(deviceLogWindow('1h', deviceLogRangeBounds('1h', undefined, anchor))).toEqual({
      label: 'Last hour',
      text: 'Logs from the last hour',
    });
  });

  it('names the picked days, and one day once', () => {
    expect(custom(new Date(2026, 8, 20), new Date(2026, 8, 23))).toEqual({
      label: `${day(20)} – ${day(23)}`,
      text: `Logs from ${day(20)} to ${day(23)}`,
    });
    expect(custom(new Date(2026, 8, 20), new Date(2026, 8, 20))).toEqual({
      label: day(20),
      text: `Logs for ${day(20)}`,
    });
    // A first day alone covers that day.
    expect(custom(new Date(2026, 8, 20)).text).toBe(`Logs for ${day(20)}`);
  });

  it('names no days where the locale of the reader is not known', () => {
    expect(deviceLogWindow('custom', null)).toEqual({ label: 'Custom range', text: 'Logs from a custom range' });
  });

  it('names the end of a link that has no first day', () => {
    expect(custom(undefined, new Date(2026, 8, 23))).toEqual({
      label: `Up to ${day(23)}`,
      text: `Logs up to ${day(23)}`,
    });
  });
});
