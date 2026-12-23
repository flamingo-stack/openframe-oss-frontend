'use client';

import type { DevicePanelActionsOptions } from '@flamingo-stack/openframe-frontend-core/components/features';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';

/** What the panel's header actions need (RBAC, CU-17tkuw6b73x), as the lib's `buildDevicePanelActions` options. */
export type DevicePanelRequirements = Required<
  Pick<DevicePanelActionsOptions, 'addDeviceRequires' | 'addCustomerRequires'>
>;

/**
 * Add Device needs Manage on Devices (the registration secret in its install command too), Add Customer Manage on
 * Customers. Unmet, the lib draws the button disabled with the reason.
 */
export function useDevicePanelRequirements(): DevicePanelRequirements {
  return {
    addDeviceRequires: usePermissionRequirement('DEVICES_MANAGE'),
    addCustomerRequires: usePermissionRequirement('CUSTOMERS_MANAGE'),
  };
}
