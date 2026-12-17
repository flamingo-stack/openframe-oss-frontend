import type { TableSkeletonColumn } from '@/app/components/shared/table-column-layout';

/** Column layout of the device's updates (design D1), read by the live table. Data only. */
export const DEVICE_UPDATES_COLUMNS = {
  update: { id: 'update', header: 'Update', width: 'flex-1 min-w-0' },
  kb: { id: 'kb', header: 'KB', width: 'w-[120px]', hideAt: 'md' },
  status: { id: 'status', header: 'Status', width: 'w-[240px]' },
  date: { id: 'date', header: 'Date', width: 'w-[120px]', hideAt: 'md' },
  open: { id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

/** Rows the loading form draws: a device has a handful of updates. */
export const DEVICE_UPDATES_SKELETON_ROWS = 3;
