'use client';

import { type DeviceNameSource, getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { type ColumnParent, useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { customerColumnParents } from '@/app/components/shared/customer-column-parents';
import { routes } from '@/lib/routes';
import type { Device } from '../types/device.types';
import { useDeviceDetails } from './use-device-details';

/** The device page's title for a device with no name of its own. */
export const UNKNOWN_DEVICE_TITLE = 'Unknown Device';

type DeviceCustomer = Pick<Device, 'organizationId' | 'organization'>;

/**
 * The level a device sits under in its column header's breadcrumbs (CU-17tkuw6gf4e): its customer, whichever page the
 * device was opened from ("Devices / <customer> / <device>"). A bar while the device is read; left out when it could
 * not be read or has no customer.
 */
export function deviceCustomerParents(device: DeviceCustomer | null | undefined, loading: boolean): ColumnParent[] {
  return customerColumnParents({ organizationId: device?.organizationId, name: device?.organization }, loading);
}

/**
 * The levels a device's sub-page (remote shell, remote desktop, file manager) sits under in its column header's
 * breadcrumbs (CU-17tkuw6dnq7): the device's customer, then the device, named as its own page titles it. Bars while
 * it is read; left out with no id, or when it could not be read.
 */
export function deviceColumnParents(
  deviceId: string,
  device: (DeviceNameSource & DeviceCustomer) | null | undefined,
  loading: boolean,
): ColumnParent[] {
  if (!deviceId) return [];
  const customer = deviceCustomerParents(device, loading);
  const href = routes.devices.details(deviceId);
  if (loading) return [...customer, { label: '', href, loading: true }];
  if (!device) return [];
  return [...customer, { label: getDeviceName(device) || UNKNOWN_DEVICE_TITLE, href }];
}

/**
 * {@link deviceColumnParents} for a page that does not read the device itself: the remote desktop's approval gate and
 * its phone notice. Mount it only where that page is the one on screen, never beside the session's own.
 */
export function useDeviceColumnParents(deviceId: string): void {
  const { deviceDetails, isLoading } = useDeviceDetails(deviceId, { polling: false });
  useColumnParents(deviceColumnParents(deviceId, deviceDetails, isLoading));
}
