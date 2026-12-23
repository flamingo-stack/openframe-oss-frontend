import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deviceLogRangeBounds, uniqueRowKeys } from './device-log-time';

// A zone west of UTC, so a local day's bounds differ from the UTC day's; put back so it cannot leak into the worker's next file.
const zone = process.env.TZ;
beforeAll(() => {
  process.env.TZ = 'America/New_York';
});
afterAll(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

describe('deviceLogRangeBounds', () => {
  const anchor = Date.parse('2026-09-21T12:00:00.000Z');

  it('counts a preset back from the anchor, and the default preset for a custom range with no days picked', () => {
    expect(deviceLogRangeBounds('1h', undefined, anchor)).toEqual({ from: '2026-09-21T11:00:00.000Z' });
    expect(deviceLogRangeBounds('7d', undefined, anchor)).toEqual({ from: '2026-09-14T12:00:00.000Z' });
    expect(deviceLogRangeBounds('custom', undefined, anchor)).toEqual({ from: '2026-09-20T12:00:00.000Z' });
  });

  it('covers the picked local days inclusively', () => {
    expect(deviceLogRangeBounds('custom', { from: new Date(2026, 8, 20), to: new Date(2026, 8, 23) }, anchor)).toEqual({
      from: '2026-09-20T04:00:00.000Z',
      to: '2026-09-24T03:59:59.999Z',
    });
  });

  it('keeps a thirty-day pick within the API limit across a DST end', () => {
    // Oct 6 – Nov 4 2026 in New York: DST ends Nov 1, so the local days span 30 days and an hour.
    expect(deviceLogRangeBounds('custom', { from: new Date(2026, 9, 6), to: new Date(2026, 10, 4) }, anchor)).toEqual({
      from: '2026-10-06T04:59:59.999Z',
      to: '2026-11-05T04:59:59.999Z',
    });
  });
});

describe('uniqueRowKeys', () => {
  it('keeps row keys unique when lines share a cursor', () => {
    expect(uniqueRowKeys(['a', 'same', 'same', 'b', 'same'])).toEqual(['a', 'same', 'same#1', 'b', 'same#2']);
  });
});
