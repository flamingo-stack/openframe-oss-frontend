'use client';

import type { DevicePanelActionsOptions } from '@flamingo-stack/openframe-frontend-core/components/features';
import { unmetRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';

/** What the panel's header actions need (RBAC, CU-17tkuw6b73x), as the lib's `buildDevicePanelActions` options. */
export type DevicePanelRequirements = Required<
  Pick<DevicePanelActionsOptions, 'addDeviceRequires' | 'addCustomerRequires'>
>;

/**
 * Add Device needs Manage on Devices, and Manage on Settings: the install command carries the tenant's registration
 * secret. Add Customer needs Manage on Customers. Unmet, the lib draws the button disabled with the reason.
 */
export function useDevicePanelRequirements(): DevicePanelRequirements {
  const devices = usePermissionRequirement('DEVICES_MANAGE');
  const settings = usePermissionRequirement('SETTINGS_MANAGE');
  return {
    addDeviceRequires: unmetRequirement(devices, settings) ?? devices,
    addCustomerRequires: usePermissionRequirement('CUSTOMERS_MANAGE'),
  };
}
