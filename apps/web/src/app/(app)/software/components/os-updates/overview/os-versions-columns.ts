import type { TableSkeletonColumn } from '@/app/components/shared/table-column-layout';

/** Column layout of the OS versions table (design 6489:155548) — data only, see `table-column-layout.ts`. */
export const OS_VERSIONS_COLUMNS = {
  version: { id: 'version', header: 'OS Version', width: 'flex-1 min-w-0' },
  edition: { id: 'edition', header: 'Edition', width: 'flex-1 min-w-0', hideAt: 'lg' },
  // Narrower than a laptop the version's name keeps the room: the row opens its devices and the end of support.
  devices: { id: 'devices', header: 'Devices', width: 'w-[96px]', hideAt: 'md' },
  supportEnds: { id: 'supportEnds', header: 'Support Ends', width: 'w-[136px]', hideAt: 'lg' },
  status: { id: 'status', header: 'Status', width: 'w-[120px] content-md:w-[160px]' },
  open: { id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

/** The table's column-settings key, shared by its loaded and loading forms. */
export const OS_VERSIONS_SETTINGS_KEY = 'os-versions';
