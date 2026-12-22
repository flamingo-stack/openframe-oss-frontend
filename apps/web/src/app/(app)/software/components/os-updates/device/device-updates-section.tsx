'use client';

import { Refresh01RightIcon, Rocket01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { deviceUpdatesSection_state$key } from '@/__generated__/deviceUpdatesSection_state.graphql';
import type { deviceUpdatesSection_updates$key } from '@/__generated__/deviceUpdatesSection_updates.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { OsRebootPending, OsUpdateManageabilityState, OsUpdateOnDeviceStatus } from '@/generated/schema-enums';
import { InstallUpdatesModal } from '../shared/install-updates-modal';
import { DeviceOsSection } from './device-os-section';
import { DeviceUpdatesTable } from './device-updates-table';
import { RestartDeviceModal } from './restart-device-modal';
import { useRestartDevice } from './use-restart-device';

const deviceUpdatesSectionStateFragment = graphql`
  fragment deviceUpdatesSection_state on DeviceOsState {
    rebootPending
    manageability {
      state
    }
  }
`;

const deviceUpdatesSectionUpdatesFragment = graphql`
  fragment deviceUpdatesSection_updates on DeviceOsUpdate @relay(plural: true) {
    status
    ...deviceUpdatesTable_updates
  }
`;

interface DeviceUpdatesSectionProps {
  state: deviceUpdatesSection_state$key | null;
  updates: deviceUpdatesSection_updates$key | null;
  hasPolicy: boolean;
  machineId: string;
  deviceName: string;
  onChanged: () => void;
}

/**
 * UPDATES (designs D1, D1c): the device's updates, Install Now for the ones it waits for (not on a device OpenFrame
 * cannot manage) and Restart Now while Windows waits for a restart.
 */
export function DeviceUpdatesSection(props: DeviceUpdatesSectionProps) {
  const { hasPolicy, machineId, deviceName, onChanged } = props;
  const loading = useLoadingScope();
  const state = useFragment(deviceUpdatesSectionStateFragment, loading ? null : props.state);
  const updates = useFragment(deviceUpdatesSectionUpdatesFragment, loading ? null : props.updates);
  const [installOpen, setInstallOpen] = useState(false);
  const [restartOpen, setRestartOpen] = useState(false);
  const { restart, restarting } = useRestartDevice(machineId, deviceName, () => {
    setRestartOpen(false);
    onChanged();
  });
  // RBAC: Install Now sends OS updates (Manage on Software); Restart Now restarts the device (Manage on Devices).
  const installRequires = usePermissionRequirement('SOFTWARE_MANAGE');
  const restartRequires = usePermissionRequirement('DEVICES_MANAGE');
  const manageable = state?.manageability?.state !== OsUpdateManageabilityState.NOT_MANAGEABLE;
  const waiting = updates?.some(update => update.status !== OsUpdateOnDeviceStatus.INSTALLED) ?? false;

  return (
    <DeviceOsSection
      title="Updates"
      actions={
        <>
          {manageable && (
            <RequirementTooltip requires={installRequires}>
              <Button
                variant="outline"
                onClick={() => setInstallOpen(true)}
                disabled={!waiting || isUnmet(installRequires)}
                leftIcon={<Rocket01Icon size={20} className="text-ods-text-secondary" />}
              >
                Install Now
              </Button>
            </RequirementTooltip>
          )}
          <RequirementTooltip requires={restartRequires}>
            <Button
              variant="outline"
              onClick={() => setRestartOpen(true)}
              disabled={state?.rebootPending !== OsRebootPending.YES || restarting || isUnmet(restartRequires)}
              leftIcon={<Refresh01RightIcon size={20} className="text-ods-text-secondary" />}
            >
              Restart Now
            </Button>
          </RequirementTooltip>
        </>
      }
    >
      <DeviceUpdatesTable updates={updates ?? null} hasPolicy={hasPolicy} />
      <InstallUpdatesModal
        mode="install"
        isOpen={installOpen}
        onClose={() => setInstallOpen(false)}
        scope={{ machineId }}
        onSent={onChanged}
      />
      <RestartDeviceModal
        isOpen={restartOpen}
        onClose={() => setRestartOpen(false)}
        deviceName={deviceName}
        onConfirm={restart}
        restarting={restarting}
      />
    </DeviceOsSection>
  );
}
