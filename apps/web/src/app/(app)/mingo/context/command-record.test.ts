import { expect, it } from 'vitest';
import { nameCommandRecord, withCommandRecords } from './command-record';

const device = { type: 'DEVICE' as const, id: 'd1', label: 'ACME-LT-042' };

it('names the record of the page in the command the hub wrote with its address', () => {
  const hub = '/disk-cleanup record://device/d1';
  expect(nameCommandRecord(hub, device)).toBe('/disk-cleanup [ACME-LT-042](record://device/d1)');
  // The page moved on, or the record is of another kind: the address stays, it is still the right record.
  expect(nameCommandRecord(hub, null)).toBe(hub);
  expect(nameCommandRecord(hub, { ...device, id: 'd2' })).toBe(hub);
  expect(nameCommandRecord(hub, { ...device, type: 'TICKET' })).toBe(hub);
  expect(nameCommandRecord('Which devices are offline?', device)).toBe('Which devices are offline?');
});

it('attaches the record a command names, once', () => {
  const item = { type: 'DEVICE', id: 'd1', label: 'ACME-LT-042' };
  const named = '/disk-cleanup [ACME-LT-042](record://device/d1)';
  expect(withCommandRecords(named)).toEqual([item]);
  expect(withCommandRecords(named, [item])).toEqual([item]);
  expect(withCommandRecords('/disk-cleanup record://device/d1')).toEqual([{ ...item, label: 'd1' }]);
});

it('attaches nothing for a plain message or a record of the hub', () => {
  expect(withCommandRecords('Look at [ACME](record://device/d1)')).toEqual([]);
  expect(withCommandRecords('/release-email [1.9](record://product_release/v1.9.0)')).toEqual([]);
});
