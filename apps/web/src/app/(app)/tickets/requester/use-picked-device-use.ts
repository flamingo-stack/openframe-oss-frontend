import { graphql, useLazyLoadQuery } from 'react-relay';
import type { usePickedDeviceUseQuery as UsePickedDeviceUseQueryType } from '@/__generated__/usePickedDeviceUseQuery.graphql';
import { machineName } from '@/app/(app)/users/utils/primary-user-presentation';
import { MachineUse } from '@/generated/schema-enums';
import { knownValue } from '@/lib/exhaustive-map';
import { toPersonOption } from './person-option';
import type { PickedDeviceUse } from './primary-user-suggestion';

/** What the picked device is to people: its primary user and whether it is shared. */
const usePickedDeviceUseQuery = graphql`
  query usePickedDeviceUseQuery($machineId: String!) {
    device(machineId: $machineId) {
      id
      machineId
      nickname
      displayName
      hostname
      use
      primaryUser {
        person {
          id
          ...personOption_person
        }
      }
    }
  }
`;

/** Suspends while it is read. Null when there is no such device. */
export function usePickedDeviceUse(deviceId: string): PickedDeviceUse | null {
  const { device } = useLazyLoadQuery<UsePickedDeviceUseQueryType>(
    usePickedDeviceUseQuery,
    { machineId: deviceId },
    { fetchPolicy: 'store-or-network' },
  );
  if (!device) return null;
  return {
    name: machineName(device),
    use: knownValue(MachineUse, device.use),
    primaryUser: device.primaryUser ? toPersonOption(device.primaryUser.person) : null,
  };
}
