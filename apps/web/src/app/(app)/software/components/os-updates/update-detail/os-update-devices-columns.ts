import type { TableSkeletonColumn } from '@/app/components/shared/table-column-layout';

/** Column layout of an update's devices, read by the live table: see `table-column-layout.ts` for why this module is data-only. */
export const OS_UPDATE_DEVICE_COLUMNS = {
  device: { id: 'device', header: 'Device', width: 'flex-1 min-w-0' },
  customer: { id: 'customer', header: 'Customer', width: 'flex-1 min-w-0', hideAt: 'md' },
  status: { id: 'statuses', header: 'Status', width: 'w-[200px]' },
  pendingSince: { id: 'pendingSince', header: 'Pending Since', width: 'w-[140px]', hideAt: 'lg', sortable: true },
  installedAt: { id: 'installedAt', header: 'Installed On', width: 'w-[140px]', hideAt: 'md', sortable: true },
  stability: { id: 'stability', header: 'Stability', width: 'w-[132px]', hideAt: 'lg', sortable: true },
  lastScan: { id: 'lastScanAt', header: 'Last Scan', width: 'w-[140px]', hideAt: 'lg', sortable: true },
  open: { id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

/** The funnels, keyed by the column each sits on: also their URL params. Customer filters by `organizationIds`. */
export const OS_UPDATE_DEVICES_FILTER_KEYS = [
  OS_UPDATE_DEVICE_COLUMNS.customer.id,
  OS_UPDATE_DEVICE_COLUMNS.status.id,
] as const;
/** The sorted columns: their ids are the fields `osUpdateDevices` sorts by. */
export const OS_UPDATE_DEVICES_SORTABLE_IDS = [
  OS_UPDATE_DEVICE_COLUMNS.pendingSince.id,
  OS_UPDATE_DEVICE_COLUMNS.installedAt.id,
  OS_UPDATE_DEVICE_COLUMNS.stability.id,
  OS_UPDATE_DEVICE_COLUMNS.lastScan.id,
] as const;
export const OS_UPDATE_DEVICES_PAGE_SIZE = 10;
export const OS_UPDATE_DEVICES_SETTINGS_KEY = 'os-update-devices';
