import type { TableSkeletonColumn } from '@/app/components/shared/table-column-layout';

/** Column layout of the policies table (design P1) — data only, see `table-column-layout.ts`. */
export const OS_POLICIES_COLUMNS = {
  name: { id: 'name', header: 'Policy', width: 'flex-1 min-w-0' },
  type: { id: 'type', header: 'Type', width: 'w-[136px]', hideAt: 'md' },
  customers: { id: 'customers', header: 'Customers', width: 'w-[160px]', hideAt: 'lg' },
  devices: { id: 'deviceCount', header: 'Devices', width: 'w-[96px]', sortable: true },
  autoUpdate: { id: 'autoUpdate', header: 'Auto-update', width: 'w-[120px]' },
  restart: { id: 'restart', header: 'Restart', width: 'w-[180px]', hideAt: 'lg' },
  when: { id: 'when', header: 'When', width: 'w-[200px]', hideAt: 'lg' },
  incidents: { id: 'incidents', header: 'Incidents', width: 'w-[120px]', hideAt: 'md' },
  open: { id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

/** The funnels, keyed by the column each sits on, and the sorted column: its id is the field `osUpdatePolicies` sorts by. */
export const OS_POLICIES_FILTER_KEYS = [OS_POLICIES_COLUMNS.type.id, OS_POLICIES_COLUMNS.customers.id] as const;
export const OS_POLICIES_SORTABLE_IDS = [OS_POLICIES_COLUMNS.devices.id] as const;

/** The table's column-settings key, shared by its loaded and loading forms. */
export const OS_POLICIES_SETTINGS_KEY = 'os-update-policies';
