'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateDeviceNameCell_device$key } from '@/__generated__/osUpdateDeviceNameCell_device.graphql';
import { DELETED_DEVICE_NAME } from '../shared/os-update-presentation';

const osUpdateDeviceNameCellFragment = graphql`
  fragment osUpdateDeviceNameCell_device on OsUpdateOnDevice {
    machine {
      nickname
      displayName
      hostname
    }
  }
`;

/** DEVICE column: the device's name, or that it is gone (the update's row outlives it). */
export function OsUpdateDeviceNameCell({ device }: { device: osUpdateDeviceNameCell_device$key }) {
  const data = useFragment(osUpdateDeviceNameCellFragment, useLoadingScope() ? null : device);
  if (!data) return <TruncateText>{''}</TruncateText>;
  return <TruncateText>{getDeviceName(data.machine) || DELETED_DEVICE_NAME}</TruncateText>;
}
