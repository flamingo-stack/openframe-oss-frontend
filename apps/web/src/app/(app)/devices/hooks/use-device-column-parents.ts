'use client';

import { type DeviceNameSource, getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { type ColumnParent, useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { routes } from '@/lib/routes';
import { useDeviceDetails } from './use-device-details';

/** The device page's title for a device with no name of its own. */
export const UNKNOWN_DEVICE_TITLE = 'Unknown Device';

/**
 * The level a device's sub-page (remote shell, remote desktop, file manager) sits under in its column header's
 * breadcrumbs (CU-17tkuw6dnq7): the device, named as its own page titles it. A bar while it is read; left out with no
 * id, or when it could not be read.
 */
export function deviceColumnParents(
  deviceId: string,
  device: DeviceNameSource | null | undefined,
  loading: boolean,
): ColumnParent[] {
  if (!deviceId) return [];
  const href = routes.devices.details(deviceId);
  if (loading) return [{ label: '', href, loading: true }];
  if (!device) return [];
  return [{ label: getDeviceName(device) || UNKNOWN_DEVICE_TITLE, href }];
}

/**
 * {@link deviceColumnParents} for a page that does not read the device itself: the remote desktop's approval gate and
 * its phone notice. Mount it only where that page is the one on screen, never beside the session's own.
 */
export function useDeviceColumnParents(deviceId: string): void {
  const { deviceDetails, isLoading } = useDeviceDetails(deviceId, { polling: false });
  useColumnParents(deviceColumnParents(deviceId, deviceDetails, isLoading));
}
