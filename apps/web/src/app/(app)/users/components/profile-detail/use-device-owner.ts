'use client';

import { fetchQuery, graphql, useRelayEnvironment } from 'react-relay';
import type { useDeviceOwnerQuery as DeviceOwnerQueryType } from '@/__generated__/useDeviceOwnerQuery.graphql';
import { readDevicePrimaryUser } from '../../../devices/utils/device-primary-user-fields';

const deviceOwnerQuery = graphql`
  query useDeviceOwnerQuery($machineId: String!) {
    device(machineId: $machineId) {
      id
      ...devicePrimaryUserFields_machine
    }
  }
`;

/** Whose a device is right now: `gone` when it no longer exists, `person` null when it is nobody's. */
export type DeviceOwner = { gone: true } | { gone: false; person: { id: string; name: string } | null };

/** Asks the server whose a device is, past the store: the page's list can be behind another technician. */
export function useDeviceOwner(): (machineId: string) => Promise<DeviceOwner> {
  const environment = useRelayEnvironment();
  return async machineId => {
    const answer = await fetchQuery<DeviceOwnerQueryType>(
      environment,
      deviceOwnerQuery,
      { machineId },
      { fetchPolicy: 'network-only' },
    ).toPromise();
    if (!answer?.device) return { gone: true };
    return { gone: false, person: readDevicePrimaryUser(answer.device).person };
  };
}
