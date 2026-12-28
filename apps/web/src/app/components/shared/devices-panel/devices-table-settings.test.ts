/**
 * What a devices panel's table takes for its layout. The loaded panel and its loading form both read it from here, so
 * the table the rows arrive in is the table already drawn: same saved column layout.
 */
import { describe, expect, it } from 'vitest';
import {
  ASSIGNED_DEVICES_TABLE_SETTINGS,
  CUSTOMER_DEVICES_TABLE_SETTINGS,
  DEVICES_TRASH_TABLE_SETTINGS,
  DEVICES_TABLE_SETTINGS,
  devicesTableGridProps,
} from './devices-table-settings';

describe('devicesTableGridProps', () => {
  it('gives the card rows no settings, whatever else is passed', () => {
    const none = { tableSettings: undefined };
    expect(devicesTableGridProps({})).toEqual(none);
    expect(devicesTableGridProps({ tableLayout: 'cards' })).toEqual(none);
    expect(devicesTableGridProps({ tableLayout: 'cards', tableSettings: DEVICES_TRASH_TABLE_SETTINGS })).toEqual(none);
  });

  it("keeps the grid table's column layout under the Devices page's key by default", () => {
    expect(devicesTableGridProps({ tableLayout: 'grid' })).toEqual({
      tableSettings: DEVICES_TABLE_SETTINGS,
    });
  });

  it("keeps the column layout under the host's own key when it passes one", () => {
    expect(devicesTableGridProps({ tableLayout: 'grid', tableSettings: CUSTOMER_DEVICES_TABLE_SETTINGS })).toEqual({
      tableSettings: CUSTOMER_DEVICES_TABLE_SETTINGS,
    });
    expect(devicesTableGridProps({ tableLayout: 'grid', tableSettings: DEVICES_TRASH_TABLE_SETTINGS })).toEqual({
      tableSettings: DEVICES_TRASH_TABLE_SETTINGS,
    });
  });

  it('gives every devices table a key of its own: two tables with one key would share a saved layout', () => {
    const keys = [
      DEVICES_TABLE_SETTINGS,
      DEVICES_TRASH_TABLE_SETTINGS,
      CUSTOMER_DEVICES_TABLE_SETTINGS,
      ASSIGNED_DEVICES_TABLE_SETTINGS,
    ].map(settings => settings.storageKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
