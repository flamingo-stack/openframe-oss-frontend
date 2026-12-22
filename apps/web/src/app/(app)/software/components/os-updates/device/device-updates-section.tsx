'use client';

import { Refresh01RightIcon, Rocket01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { deviceUpdatesSection_state$key } from '@/__generated__/deviceUpdatesSection_state.graphql';
import type { deviceUpdatesSection_updates$key } from '@/__generated__/deviceUpdatesSection_updates.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { ContentErrorBoundary } from '@/app/components/shared';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { OsRebootPending, OsUpdateManageabilityState, OsUpdateOnDeviceStatus } from '@/generated/schema-enums';
import { SoftwareListFrame } from '../../shared/software-list-frame';
import { InstallUpdatesModal } from '../shared/install-updates-modal';
import { DeviceOsSection } from './device-os-section';
import {
  DEVICE_UPDATES_FILTER_KEYS,
  DEVICE_UPDATES_PAGE_SIZE,
  DEVICE_UPDATES_PARAM_PREFIX,
  DEVICE_UPDATES_SORTABLE_IDS,
} from './device-updates-columns';
import { DeviceUpdatesTable } from './device-updates-table';
import { RestartDeviceModal } from './restart-device-modal';
import type { DeviceOsRefresh } from './use-device-os-updates-refresh';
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
  }
`;

interface DeviceUpdatesSectionProps {
  state: deviceUpdatesSection_state$key | null;
  updates: deviceUpdatesSection_updates$key | null;
  hasPolicy: boolean;
  refresh: DeviceOsRefresh;
  machineId: string;
  deviceName: string;
  onChanged: () => void;
}

/**
 * UPDATES (designs D1, D1c): the device's updates, Install Now for the ones it waits for (not on a device OpenFrame
 * cannot manage) and Restart Now while Windows waits for a restart.
 */
export function DeviceUpdatesSection(props: DeviceUpdatesSectionProps) {
  const { hasPolicy, refresh, machineId, deviceName, onChanged } = props;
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
      {/* Its own boundary: a page that fails leaves the sections above and the device's actions in place. */}
      <ContentErrorBoundary message="Couldn't load this device's updates.">
        <SoftwareListFrame
          paramPrefix={DEVICE_UPDATES_PARAM_PREFIX}
          paging={{ pageSize: DEVICE_UPDATES_PAGE_SIZE, list: 'deviceOsUpdates', keepScroll: true }}
          placeholder={null}
          sortableIds={DEVICE_UPDATES_SORTABLE_IDS}
          filterKeys={DEVICE_UPDATES_FILTER_KEYS}
        >
          {list => <DeviceUpdatesTable machineId={machineId} hasPolicy={hasPolicy} refresh={refresh} list={list} />}
        </SoftwareListFrame>
      </ContentErrorBoundary>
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
