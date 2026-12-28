import type { DataTableSettings } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { TableLayout } from '@/app/hooks/use-table-layout';

/**
 * The Devices page's grid table settings: the gear's menu of columns, with the viewer's layout (hidden columns, their
 * order, resized widths) kept in the browser. One key for both panels: they draw the same page.
 */
export const DEVICES_TABLE_SETTINGS: DataTableSettings = { storageKey: 'devices' };

/**
 * The Trash's settings, under its own key: it draws other columns than the Devices page (no USER or SOURCES, no
 * customer when opened from one customer), so one saved layout would not fit both. The key is the one the page had as
 * the devices archive, so the layouts viewers saved there still apply.
 */
export const DEVICES_TRASH_TABLE_SETTINGS: DataTableSettings = { storageKey: 'devices-archive' };

/** A customer's Devices tab, under its own key: its table has no customer column. */
export const CUSTOMER_DEVICES_TABLE_SETTINGS: DataTableSettings = { storageKey: 'customer-devices' };

/** The devices assigned to an item (the assignments panel), under their own key. */
export const ASSIGNED_DEVICES_TABLE_SETTINGS: DataTableSettings = { storageKey: 'assigned-devices' };

/**
 * What a devices panel's table takes for its layout, in the loaded panel and in its loading form alike (they are the
 * same table: a loading table under another key would jump when the rows arrive).
 *
 * The card rows do not take the settings.
 */
export function devicesTableGridProps({
  tableLayout,
  tableSettings,
}: {
  tableLayout?: TableLayout;
  tableSettings?: DataTableSettings;
}): { tableSettings: DataTableSettings | undefined } {
  return { tableSettings: tableLayout === 'grid' ? (tableSettings ?? DEVICES_TABLE_SETTINGS) : undefined };
}
