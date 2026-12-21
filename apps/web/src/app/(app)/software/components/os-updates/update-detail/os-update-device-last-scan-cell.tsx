'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateDeviceLastScanCell_device$key } from '@/__generated__/osUpdateDeviceLastScanCell_device.graphql';
import { OsUpdateScanState } from '@/generated/schema-enums';
import { parseInstant } from '@/lib/graphql-scalars';
import { WarningValue } from '../shared/warning-value';

const osUpdateDeviceLastScanCellFragment = graphql`
  fragment osUpdateDeviceLastScanCell_device on OsUpdateOnDevice {
    lastScanAt
    scanState
  }
`;

const STALE_SCAN_HINT = "This device hasn't checked for updates in a while, so its status may be out of date.";

/** LAST SCAN (design U2): how long ago the device last checked for updates, ⚠ once the backend calls the scan stale. */
export function OsUpdateDeviceLastScanCell({ device: ref }: { device: osUpdateDeviceLastScanCell_device$key }) {
  const device = useFragment(osUpdateDeviceLastScanCellFragment, useLoadingScope() ? null : ref);
  if (!device) return <WarningValue value={null} />;
  const lastScan = device.lastScanAt ? parseInstant(device.lastScanAt) : null;
  return (
    <WarningValue
      value={{
        text: lastScan ? formatRelativeTime(lastScan) : null,
        warning: device.scanState === OsUpdateScanState.STALE ? STALE_SCAN_HINT : undefined,
      }}
    />
  );
}
