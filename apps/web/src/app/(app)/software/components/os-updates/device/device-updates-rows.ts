import type { DataTableFilterOption, DataTableSortState } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { deviceUpdatesTable_updates$data } from '@/__generated__/deviceUpdatesTable_updates.graphql';
import { OsUpdateOnDeviceStatus } from '@/generated/schema-enums';
import { type Instant, parseInstant } from '@/lib/graphql-scalars';
import { deviceStatusTag } from '../shared/os-update-presentation';

/** What the device's table filters and sorts by: its rows are read whole (`deviceOsUpdates` is not paged). */
export type DeviceUpdateRowFacts = Pick<
  deviceUpdatesTable_updates$data[number],
  'installedAt' | 'lastInstallFailedAt' | 'status'
>;

/** The DATE column's instant: when a failed update last failed, else when it was installed. */
export function deviceUpdateDate(row: DeviceUpdateRowFacts): Instant | null {
  return (row.status === OsUpdateOnDeviceStatus.FAILED ? row.lastInstallFailedAt : row.installedAt) ?? null;
}

/** The Status funnel: the statuses the device's updates have, worded as the tags are. */
export function deviceUpdateStatusOptions(rows: readonly DeviceUpdateRowFacts[]): DataTableFilterOption[] {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
  return [...counts].map(([value, count]) => ({ id: value, value, label: deviceStatusTag(value).label, count }));
}

/**
 * The rows the table shows: those of the selected statuses, by DATE when its header is sorted (no date last, either
 * way), else in the backend's order (pending first, then installed, newest first).
 */
export function visibleDeviceUpdates<T extends DeviceUpdateRowFacts>(
  rows: readonly T[],
  statuses: readonly string[],
  sort: DataTableSortState | null,
): T[] {
  const kept = statuses.length > 0 ? rows.filter(row => statuses.includes(row.status)) : [...rows];
  if (!sort) return kept;
  const time = (row: T) => {
    const at = deviceUpdateDate(row);
    return at ? (parseInstant(at)?.getTime() ?? null) : null;
  };
  return kept
    .map((row, index) => ({ row, index, at: time(row) }))
    .sort((a, b) => {
      if (a.at === null || b.at === null) return a.at === b.at ? a.index - b.index : a.at === null ? 1 : -1;
      return sort.desc ? b.at - a.at : a.at - b.at;
    })
    .map(entry => entry.row);
}
