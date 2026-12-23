'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { createPortal } from 'react-dom';
import { graphql, useFragment } from 'react-relay';
import type { deviceOsUpdatesSections_query$key } from '@/__generated__/deviceOsUpdatesSections_query.graphql';
import { AutoUpdateSection } from './auto-update-section';
import { DeviceUnstableNotice } from './device-unstable-notice';
import { DeviceUpdatesSection } from './device-updates-section';
import type { DeviceOsRefresh } from './use-device-os-updates-refresh';
import { WindowsUpdateSection } from './windows-update-section';

const deviceOsUpdatesSectionsFragment = graphql`
  fragment deviceOsUpdatesSections_query on Query @argumentDefinitions(machineId: { type: "String!" }) {
    deviceOsState(machineId: $machineId) {
      ...windowsUpdateSection_state
      ...autoUpdateSection_state
      ...deviceUpdatesSection_state
    }
    deviceOsUpdatePolicy(machineId: $machineId) {
      ...autoUpdateSection_policy
    }
    deviceOsUpdates(machineId: $machineId) {
      ...deviceUpdatesSection_updates
      ...deviceUnstableNotice_updates
    }
  }
`;

export interface DeviceOsUpdatesTarget {
  machineId: string;
  organizationId: string | null;
  /** The device's own name, for the toasts and the restart prompt. */
  deviceName: string;
  /** Where the tab shows the device's unstable notice: above its OS cards (design D1). */
  noticeSlot: HTMLElement | null;
}

interface DeviceOsUpdatesSectionsProps extends DeviceOsUpdatesTarget {
  /** Null while loading: every section draws its loading form. */
  query: deviceOsUpdatesSections_query$key | null;
  /** When the updates table, a query of its own, reads itself again. */
  refresh: DeviceOsRefresh;
  onChanged: () => void;
}

/**
 * The three OS update sections of the device's OS tab (designs D1, D1b, D1c), loaded or as their loading forms. The
 * notice of an update the device became unstable after comes with the same read and is drawn at the top of the tab.
 */
export function DeviceOsUpdatesSections({
  query: ref,
  refresh,
  onChanged,
  noticeSlot,
  ...target
}: DeviceOsUpdatesSectionsProps) {
  const data = useFragment(deviceOsUpdatesSectionsFragment, useLoadingScope() ? null : ref);
  const state = data?.deviceOsState ?? null;
  const policy = data?.deviceOsUpdatePolicy ?? null;
  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      {noticeSlot && createPortal(<DeviceUnstableNotice updates={data?.deviceOsUpdates ?? null} />, noticeSlot)}
      <WindowsUpdateSection state={state} machineId={target.machineId} deviceName={target.deviceName} />
      <AutoUpdateSection state={state} policy={policy} {...target} onChanged={onChanged} />
      <DeviceUpdatesSection
        state={state}
        updates={data?.deviceOsUpdates ?? null}
        hasPolicy={Boolean(policy)}
        refresh={refresh}
        machineId={target.machineId}
        deviceName={target.deviceName}
        onChanged={onChanged}
      />
    </div>
  );
}
