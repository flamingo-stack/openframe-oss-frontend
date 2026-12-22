'use client';

import { Refresh01RightIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { windowsUpdateSection_state$key } from '@/__generated__/windowsUpdateSection_state.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { OsRebootPending, OsUpdateScanState } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { presentationFor } from '@/lib/exhaustive-map';
import { formatDate, formatDateTime } from '@/lib/format-date';
import { parseInstant, parseLocalDate } from '@/lib/graphql-scalars';
import { SummaryCard } from '../../shared/summary-card';
import { WarningValue } from '../shared/warning-value';
import { DeviceOsSection } from './device-os-section';
import { useScanDeviceOsUpdates } from './use-scan-device-os-updates';

const windowsUpdateSectionFragment = graphql`
  fragment windowsUpdateSection_state on DeviceOsState {
    lastScanAt
    scanState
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

/** Why the last scan is marked: the backend calls it STALE (design D1's ⚠ beside Last scan). */
const STALE_SCAN_HINT =
  "Windows hasn't checked for updates in a while, so the updates below may be out of date. Scan Now asks it to check.";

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

/** WINDOWS UPDATE (design D1): when the device last checked (⚠ once that is old), whether it waits for a restart, its end of support. */
export function WindowsUpdateSection({ state: ref, machineId, deviceName }: WindowsUpdateSectionProps) {
  const state = useFragment(windowsUpdateSectionFragment, useLoadingScope() ? null : ref);
  const { scan, scanning } = useScanDeviceOsUpdates(machineId, deviceName);
  // RBAC: a scan is a command the backend guards with Manage on Software.
  const scanRequires = usePermissionRequirement('SOFTWARE_MANAGE');
  const lastScan = state?.lastScanAt ? parseInstant(state.lastScanAt) : null;
  const rebootPending = state?.rebootPending ? presentationFor(REBOOT_PENDING_LABEL, state.rebootPending) : null;
  return (
    <DeviceOsSection
      title="Windows Update"
      actions={
        <RequirementTooltip requires={scanRequires}>
          <Button
            variant="outline"
            onClick={scan}
            disabled={!state || scanning || isUnmet(scanRequires)}
            loading={scanning}
            leftIcon={<Refresh01RightIcon size={20} className="text-ods-text-secondary" />}
          >
            Scan Now
          </Button>
        </RequirementTooltip>
      }
    >
      <SummaryCard
        columns={3}
        fields={[
          {
            label: 'Last scan',
            value: state ? (
              <WarningValue
                value={{
                  text: lastScan ? formatDateTime(lastScan) : 'Never',
                  warning: state.scanState === OsUpdateScanState.STALE ? STALE_SCAN_HINT : undefined,
                }}
              />
            ) : null,
          },
          { label: 'Restart pending', value: rebootPending ?? EMPTY_VALUE },
          { label: 'Support', value: supportLabel(state?.endOfSupportAt, state?.supportEnded) },
        ]}
      />
    </DeviceOsSection>
  );
}
