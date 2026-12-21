import type { TableSkeletonColumn } from '@/app/components/shared/table-column-layout';

/** Column layout of the device's updates (design D1), read by the live table. Data only. */
export const DEVICE_UPDATES_COLUMNS = {
  update: { id: 'update', header: 'Update', width: 'flex-1 min-w-0' },
  kb: { id: 'kb', header: 'KB', width: 'w-[120px]', hideAt: 'md' },
  status: { id: 'status', header: 'Status', width: 'flex-1 min-w-0 content-md:w-[240px] content-md:flex-none' },
  date: { id: 'date', header: 'Date', width: 'w-[120px]', hideAt: 'md', sortable: true },
  stability: { id: 'stability', header: 'Stability', width: 'w-[120px]', hideAt: 'lg' },
  open: { id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

/** Rows the loading form draws: a device has a handful of updates. */
export const DEVICE_UPDATES_SKELETON_ROWS = 3;

/** The funnel, keyed by its column, and the sorted column: its id is the field `deviceOsUpdatesConnection` sorts by. */
export const DEVICE_UPDATES_FILTER_KEYS = [DEVICE_UPDATES_COLUMNS.status.id] as const;
export const DEVICE_UPDATES_SORTABLE_IDS = [DEVICE_UPDATES_COLUMNS.date.id] as const;

/** The design pages the device's updates by 10, as every Software list. */
export const DEVICE_UPDATES_PAGE_SIZE = 10;

/** The list's URL keys on the device page (`osUpdatesCursor`, `osUpdatesStatus`, `osUpdatesSortBy`, …). */
export const DEVICE_UPDATES_PARAM_PREFIX = 'osUpdates';
