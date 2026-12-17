'use client';

import { Refresh01RightIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { windowsUpdateSection_state$key } from '@/__generated__/windowsUpdateSection_state.graphql';
import { OsRebootPending } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { presentationFor } from '@/lib/exhaustive-map';
import { formatDate, formatDateTime } from '@/lib/format-date';
import { parseInstant, parseLocalDate } from '@/lib/graphql-scalars';
import { SummaryCard } from '../../shared/summary-card';
import { DeviceOsSection } from './device-os-section';
import { useScanDeviceOsUpdates } from './use-scan-device-os-updates';

const windowsUpdateSectionFragment = graphql`
  fragment windowsUpdateSection_state on DeviceOsState {
    lastScanAt
    rebootPending
    endOfSupportAt
    supportEnded
  }
`;

const REBOOT_PENDING_LABEL = {
  [OsRebootPending.YES]: 'Yes',
  [OsRebootPending.NO]: 'No',
  [OsRebootPending.UNKNOWN]: 'Unknown',
} satisfies Record<OsRebootPending, string>;

/** "Until 10/12/27", or "Ended …" once Microsoft stopped updating the device's Windows version. */
function supportLabel(day: string | null | undefined, ended: boolean | null | undefined): string {
  const date = day ? parseLocalDate(day) : null;
  if (!date) return EMPTY_VALUE;
  return `${ended ? 'Ended' : 'Until'} ${formatDate(date)}`;
}

interface WindowsUpdateSectionProps {
  state: windowsUpdateSection_state$key | null;
  machineId: string;
  deviceName: string;
}

/** WINDOWS UPDATE (design D1): when the device last checked, whether it waits for a restart, its end of support. */
export function WindowsUpdateSection({ state: ref, machineId, deviceName }: WindowsUpdateSectionProps) {
  const state = useFragment(windowsUpdateSectionFragment, useLoadingScope() ? null : ref);
  const { scan, scanning } = useScanDeviceOsUpdates(machineId, deviceName);
  const lastScan = state?.lastScanAt ? parseInstant(state.lastScanAt) : null;
  const rebootPending = state?.rebootPending ? presentationFor(REBOOT_PENDING_LABEL, state.rebootPending) : null;
  return (
    <DeviceOsSection
      title="Windows Update"
      actions={
        <Button
          variant="outline"
          onClick={scan}
          disabled={!state || scanning}
          loading={scanning}
          leftIcon={<Refresh01RightIcon size={20} className="text-ods-text-secondary" />}
        >
          Scan Now
        </Button>
      }
    >
      <SummaryCard
        columns={3}
        fields={[
          { label: 'Last scan', value: lastScan ? formatDateTime(lastScan) : 'Never' },
          { label: 'Restart pending', value: rebootPending ?? EMPTY_VALUE },
          { label: 'Support', value: supportLabel(state?.endOfSupportAt, state?.supportEnded) },
        ]}
      />
    </DeviceOsSection>
  );
}
