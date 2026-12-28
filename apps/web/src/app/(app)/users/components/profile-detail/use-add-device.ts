'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useAddDeviceMutation as AddDeviceMutationType } from '@/__generated__/useAddDeviceMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { primaryUserErrorsDescription } from '../../utils/primary-user-presentation';
import { useDeviceOwner } from './use-device-owner';
import { useRefreshProfile } from './use-refresh-profile';

/**
 * `setMachinePrimaryUser` (CONTRACT.md 0.15 t6): gives the device to the person. The payload holds the device as it is
 * now; the person's own list of devices is read again.
 */
const addDeviceMutation = graphql`
  mutation useAddDeviceMutation($input: SetMachinePrimaryUserInput!) {
    setMachinePrimaryUser(input: $input) {
      machine {
        id
        spareSince
        ...devicePrimaryUserFields_machine
      }
      userErrors {
        code
        message
        field
      }
    }
  }
`;

export const ADD_DEVICE_LABEL = 'Add Device';

const NOT_ADDED = 'Device not added';

/**
 * Add Device (Figma IAM, 6.1, 6.8, 10.4). A refusal says why in a toast and leaves the window open for another pick:
 * for a device that went to someone else meanwhile, whose it is now.
 */
export function useAddDevice(
  person: { id: string; name: string },
  { onAdded, onRefused }: { onAdded: () => void; onRefused: () => void },
): { add: (device: { machineId: string; name: string }) => void; adding: boolean } {
  const { toast } = useToast();
  const readOwner = useDeviceOwner();
  const refreshProfile = useRefreshProfile();
  const [commit, isAdding] = useMutation<AddDeviceMutationType>(addDeviceMutation);

  const add = ({ machineId, name }: { machineId: string; name: string }) => {
    const fail = (description: string) => {
      toast({ title: NOT_ADDED, description, variant: 'destructive' });
    };
    commit({
      variables: { input: { machineId, personId: person.id } },
      onCompleted: ({ setMachinePrimaryUser: { userErrors } }) => {
        refreshProfile(person.id);
        markListChanged('directoryUsers');
        if (userErrors.length === 0) {
          onAdded();
          toast({
            title: 'Device added',
            description: `${name} is now a device of ${person.name}.`,
            variant: 'success',
          });
          return;
        }
        onRefused();
        const refuse = (owner: string | null) =>
          fail(primaryUserErrorsDescription(userErrors, { device: name, person: person.name, owner }));
        if (!userErrors.some(({ code }) => code === 'MACHINE_HAS_PRIMARY_USER')) {
          refuse(null);
          return;
        }
        // The refusal does not say whose the device is; unread, it is "someone else".
        readOwner(machineId).then(
          owner => refuse(owner.gone ? null : (owner.person?.name ?? null)),
          () => refuse(null),
        );
      },
      onError: error => fail(getRelayErrorMessage(error, 'Try again in a moment.')),
    });
  };

  return { add, adding: isAdding };
}
