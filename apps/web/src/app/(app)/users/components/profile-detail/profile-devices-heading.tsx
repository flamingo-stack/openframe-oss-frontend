'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { CustomerTabHeader } from '../../../customers/components/details-tabs/customer-tab-header';
import { ADD_DEVICE_LABEL } from './use-add-device';

/** "Devices", what the table holds, and Add Device (none for a person who cannot be given one). */
export function ProfileDevicesHeading({
  subtitle,
  onAdd,
  disabled,
}: {
  subtitle: string;
  onAdd: (() => void) | undefined;
  /** The person is still read. */
  disabled: boolean;
}) {
  // The primary user is the device's (Manage on Devices, RBAC), as on the device pages.
  const manageDevices = usePermissionRequirement('DEVICES_MANAGE');
  return (
    <CustomerTabHeader
      title="Devices"
      subtitle={subtitle}
      rightActions={
        onAdd && (
          <RequirementTooltip requires={manageDevices}>
            <Button variant="outline" disabled={disabled || isUnmet(manageDevices)} onClick={onAdd}>
              {ADD_DEVICE_LABEL}
            </Button>
          </RequirementTooltip>
        )
      }
    />
  );
}
