'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { usePrimaryUserDeviceClearMutation as ClearMutationType } from '@/__generated__/usePrimaryUserDeviceClearMutation.graphql';
import type { usePrimaryUserDeviceMutation as SetMutationType } from '@/__generated__/usePrimaryUserDeviceMutation.graphql';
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
        use
        spareSince
      }
      released {
        id
        use
        spareSince
      }
      userErrors {
        code
        message
        field
      }
    }
  }
`;

/** `clearMachinePrimaryUser`: the device becomes a spare; the directory's user does not come back (O4). */
const clearPrimaryUserMutation = graphql`
  mutation usePrimaryUserDeviceClearMutation($input: MachineIdInput!) {
    clearMachinePrimaryUser(input: $input) {
      machine {
        id
        use
        spareSince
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
  const [commitClear, isClearing] = useMutation<ClearMutationType>(clearPrimaryUserMutation);

  const finish = (errors: readonly { code: string; message: string }[], success: { title: string; text: string }) => {
    refreshProfile(person.id);
    markListChanged('directoryUsers');
    if (errors.length > 0) {
      toast({ title: FAILED, description: primaryUserErrorsDescription(errors), variant: 'destructive' });
      return;
    }
    onDone();
    toast({ title: success.title, description: success.text, variant: 'success' });
  };
  const onError = (error: Error) => {
    toast({
      title: FAILED,
      description: getRelayErrorMessage(error, 'Try again in a moment.'),
      variant: 'destructive',
    });
  };

  const change = (next: DeviceChange) => {
    if (next.kind === 'clear') {
      commitClear({
        variables: { input: { machineId: next.machineId } },
        onCompleted: ({ clearMachinePrimaryUser: { userErrors } }) =>
          finish(userErrors, {
            title: 'Device cleared',
            text: `${next.deviceName} is a spare now.`,
          }),
        onError,
      });
      return;
    }
    commitSet({
      variables: {
        input: { machineId: next.machineId, personId: person.id, releaseMachineId: next.releaseMachineId },
      },
      onCompleted: ({ setMachinePrimaryUser: { userErrors } }) =>
        finish(userErrors, {
          title: 'Device changed',
          text: next.releaseMachineId
            ? `${person.name} is the primary user of ${next.deviceName} now. The old device is a spare.`
            : `${person.name} is the primary user of ${next.deviceName} now.`,
        }),
      onError,
    });
  };

  return { change, changing: isSetting || isClearing };
}
