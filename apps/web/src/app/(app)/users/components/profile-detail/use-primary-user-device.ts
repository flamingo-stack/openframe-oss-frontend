'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { usePrimaryUserDeviceMutation as SetMutationType } from '@/__generated__/usePrimaryUserDeviceMutation.graphql';
import { useClearPrimaryUser } from '@/app/(app)/devices/hooks/use-clear-primary-user';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { primaryUserErrorsDescription } from '../../utils/primary-user-presentation';
import { useRefreshProfile } from './use-refresh-profile';

/**
 * `setMachinePrimaryUser` (CONTRACT.md 0.15 t6): gives the device to the person. `releaseMachineId` is the device it
 * replaces for them, which becomes a spare in the same step (F129). The payload holds both devices as they are now, so
 * their `use`, `primaryUser` and `spareSince` need no second read; the person's own list of devices does.
 */
const setPrimaryUserMutation = graphql`
  mutation usePrimaryUserDeviceMutation($input: SetMachinePrimaryUserInput!) {
    setMachinePrimaryUser(input: $input) {
      machine {
        id
        spareSince
        ...devicePrimaryUserFields_machine
      }
      released {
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

/** One change from the Change dialog: give `machineId` to the person instead of `releaseMachineId`, or clear it. */
export type DeviceChange =
  | { kind: 'assign'; machineId: string; deviceName: string; releaseMachineId: string | null }
  | { kind: 'clear'; machineId: string; deviceName: string };

const FAILED = "Could not change the person's device";

/**
 * Change on the user page's Devices block (F23, F129, F132): assign one of the customer's spare devices, or clear the
 * person's device. A refusal (the device went to someone else meanwhile, F132; it is gone; the person cannot have it)
 * is told in a toast, and the person is read again so the block shows what is true now. Either way the person's list
 * of devices is read again: the payload carries the devices, not the person.
 */
export function usePrimaryUserDevice(
  person: { id: string; name: string },
  { onDone }: { onDone: () => void },
): { change: (change: DeviceChange) => void; changing: boolean } {
  const { toast } = useToast();
  const refreshProfile = useRefreshProfile();
  const [commitSet, isSetting] = useMutation<SetMutationType>(setPrimaryUserMutation);
  const { clear, clearing } = useClearPrimaryUser();

  const succeed = (title: string, description: string) => {
    onDone();
    toast({ title, description, variant: 'success' });
  };
  const fail = (reason: string) => {
    toast({ title: FAILED, description: reason, variant: 'destructive' });
  };

  const change = (next: DeviceChange) => {
    if (next.kind === 'clear') {
      clear({
        machineId: next.machineId,
        personId: person.id,
        onCleared: () => succeed('Device cleared', `${next.deviceName} is a spare now.`),
        onFailed: fail,
      });
      return;
    }
    commitSet({
      variables: {
        input: { machineId: next.machineId, personId: person.id, releaseMachineId: next.releaseMachineId },
      },
      onCompleted: ({ setMachinePrimaryUser: { userErrors } }) => {
        refreshProfile(person.id);
        markListChanged('directoryUsers');
        if (userErrors.length > 0) {
          fail(primaryUserErrorsDescription(userErrors));
          return;
        }
        succeed(
          'Device changed',
          next.releaseMachineId
            ? `${person.name} is the primary user of ${next.deviceName} now. The old device is a spare.`
            : `${person.name} is the primary user of ${next.deviceName} now.`,
        );
      },
      onError: error => fail(getRelayErrorMessage(error, 'Try again in a moment.')),
    });
  };

  return { change, changing: isSetting || clearing };
}
