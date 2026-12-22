'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { machineNameCell_device$key } from '@/__generated__/machineNameCell_device.graphql';
import { DeviceNameCell } from './device-name-cell';

const machineNameCellFragment = graphql`
  fragment machineNameCell_device on Machine {
    machineId
    hostname
    displayName
    nickname
    type
  }
`;

/** The DEVICE column of a modal's list (designs P1d, U1d): the device's name beside its type's tile. */
export function MachineNameCell({ device: ref }: { device: machineNameCell_device$key }) {
  const device = useFragment(machineNameCellFragment, useLoadingScope() ? null : ref);
  return <DeviceNameCell type={device?.type} name={device ? getDeviceName(device) || device.machineId : null} />;
}
