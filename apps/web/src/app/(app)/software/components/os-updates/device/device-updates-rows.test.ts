import { describe, expect, it } from 'vitest';
import { OsUpdateOnDeviceStatus } from '@/generated/schema-enums';
import { asInstant } from '@/lib/graphql-scalars';
import { deviceUpdateStatusOptions, visibleDeviceUpdates } from './device-updates-rows';

const { FAILED, INSTALLED, NOT_INSTALLED } = OsUpdateOnDeviceStatus;
const rows = [
  { id: 'a', status: NOT_INSTALLED, installedAt: null, lastInstallFailedAt: null },
  { id: 'b', status: INSTALLED, installedAt: asInstant('2026-11-18T10:00:00Z'), lastInstallFailedAt: null },
  { id: 'c', status: FAILED, installedAt: null, lastInstallFailedAt: asInstant('2026-11-20T10:00:00Z') },
  { id: 'd', status: INSTALLED, installedAt: asInstant('2026-11-10T10:00:00Z'), lastInstallFailedAt: null },
];
const ids = (list: readonly { id: string }[]) => list.map(row => row.id);

describe('visibleDeviceUpdates', () => {
  it("keeps the backend's order unsorted and unfiltered", () => {
    expect(ids(visibleDeviceUpdates(rows, [], null))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keeps the picked statuses', () => {
    expect(ids(visibleDeviceUpdates(rows, ['INSTALLED'], null))).toEqual(['b', 'd']);
  });

  it("sorts by the DATE column's day, a failure by when it failed, no date last either way", () => {
    expect(ids(visibleDeviceUpdates(rows, [], { id: 'date', desc: true }))).toEqual(['c', 'b', 'd', 'a']);
    expect(ids(visibleDeviceUpdates(rows, [], { id: 'date', desc: false }))).toEqual(['d', 'b', 'c', 'a']);
  });
});

describe('deviceUpdateStatusOptions', () => {
  it('offers the statuses the device has, counted, worded as the tags', () => {
    expect(deviceUpdateStatusOptions(rows)).toEqual([
      { id: 'NOT_INSTALLED', value: 'NOT_INSTALLED', label: 'Not installed', count: 1 },
      { id: 'INSTALLED', value: 'INSTALLED', label: 'Installed', count: 2 },
      { id: 'FAILED', value: 'FAILED', label: 'Failed', count: 1 },
    ]);
  });
});
