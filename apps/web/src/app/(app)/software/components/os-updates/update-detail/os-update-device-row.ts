import type { osUpdateDevicesTableQuery$data } from '@/__generated__/osUpdateDevicesTableQuery.graphql';
import { routes } from '@/lib/routes';

export type OsUpdateDeviceRow = osUpdateDevicesTableQuery$data['osUpdateDevices']['edges'][number]['node'];

/** The device's OS tab, or null for a device that is gone. */
export function osUpdateDeviceHref(row: OsUpdateDeviceRow): string | null {
  return row.machine ? routes.devices.details(row.machineId, { tab: 'os' }) : null;
}
