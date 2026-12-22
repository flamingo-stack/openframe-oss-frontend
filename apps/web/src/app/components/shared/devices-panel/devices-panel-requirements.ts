'use client';

import {
  type ActionRequirement,
  type PageActionButton,
  unmetRequirement,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';

/** What the panel's header actions need (RBAC, CU-17tkuw6b73x). */
export interface DevicePanelRequirements {
  /** Manage on Devices, and Manage on Settings: the install command carries the tenant's registration secret. */
  addDevice: ActionRequirement;
  addCustomer: ActionRequirement;
}

export function useDevicePanelRequirements(): DevicePanelRequirements {
  const devices = usePermissionRequirement('DEVICES_MANAGE');
  const settings = usePermissionRequirement('SETTINGS_MANAGE');
  return {
    addDevice: unmetRequirement(devices, settings) ?? devices,
    addCustomer: usePermissionRequirement('CUSTOMERS_MANAGE'),
  };
}

/**
 * The lib's `buildDevicePanelActions` with their requirements: it takes none, so its Add Device and Add Customer are
 * found by label. Unmet, the lib draws them disabled with the reason.
 */
export function withDevicePanelRequirements(
  actions: PageActionButton[],
  requirements: DevicePanelRequirements,
): PageActionButton[] {
  return actions.map(action => {
    if (action.label === 'Add Device') return { ...action, requires: requirements.addDevice };
    if (action.label === 'Add Customer') return { ...action, requires: requirements.addCustomer };
    return action;
  });
}
