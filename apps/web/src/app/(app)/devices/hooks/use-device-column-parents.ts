'use client';

import { type DeviceNameSource, getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  type PageBreadcrumbParent,
  useColumnParents,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { customerColumnParents } from '@/app/components/shared/customer-column-parents';
import { useCustomerOrigin } from '@/app/components/shared/customer-origin';
import { routes } from '@/lib/routes';
import type { Device } from '../types/device.types';
import { useDeviceDetails } from './use-device-details';

/** The device page's title for a device with no name of its own. */
export const UNKNOWN_DEVICE_TITLE = 'Unknown Device';

type DeviceCustomer = Pick<Device, 'organizationId' | 'organization'>;

/**
 * The level a device sits under in its column header's breadcrumbs (CU-17tkuw6gf4e): its customer, when the device was
 * opened over that customer's page ("Devices / <customer> / <device>"); none from anywhere else (CU-17tkuw6gty9). A
 * bar while the device is read; left out when it could not be read or has no customer.
 */
export function useDeviceCustomerParents(
  deviceId: string,
  device: DeviceCustomer | null | undefined,
  loading: boolean,
): PageBreadcrumbParent[] {
  const origin = useCustomerOrigin(routes.devices.details(deviceId));
  return customerColumnParents({ organizationId: device?.organizationId, name: device?.organization }, loading, origin);
}

/**
 * The levels a device's sub-page (remote shell, remote desktop, file manager) sits under in its column header's
 * breadcrumbs (CU-17tkuw6dnq7): the device's customer, where the device page has it (`useDeviceCustomerParents`), then
 * the device, named as its own page titles it. Bars while it is read; left out with no id, or when it could not be
 * read.
 */
export function useDeviceLevels(
  deviceId: string,
  device: (DeviceNameSource & DeviceCustomer) | null | undefined,
  loading: boolean,
): PageBreadcrumbParent[] {
  const customer = useDeviceCustomerParents(deviceId, device, loading);
  if (!deviceId) return [];
  const href = routes.devices.details(deviceId);
  if (loading) return [...customer, { label: '', href, loading: true }];
  if (!device) return [];
  return [...customer, { label: getDeviceName(device) || UNKNOWN_DEVICE_TITLE, href }];
}

/**
 * {@link useDeviceLevels} for a page that does not read the device itself: the remote desktop's approval gate and
 * its phone notice. Mount it only where that page is the one on screen, never beside the session's own.
 */
export function useDeviceColumnParents(deviceId: string): void {
  const { deviceDetails, isLoading } = useDeviceDetails(deviceId, { polling: false });
  useColumnParents(useDeviceLevels(deviceId, deviceDetails, isLoading));
}
