'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useSetMachineUseMutation as SetMachineUseMutationType } from '@/__generated__/useSetMachineUseMutation.graphql';
import { primaryUserErrorsDescription } from '@/app/(app)/users/utils/primary-user-presentation';
import { FreeMachineUse } from '@/generated/schema-enums';
import { getRelayErrorMessage } from '@/lib/handle-api-error';

/**
 * `setMachineUse` (CONTRACT.md 0.15 t6): SPARE (the device waits for a person) or SHARED (shared on purpose, nobody's).
 * Only on a device with no primary user; with one it is refused (`MACHINE_HAS_PRIMARY_USER`). There is no way back to
 * "nobody decided" (O4). The payload holds the device as it is now, so its page redraws from the store.
 */
const setMachineUseMutation = graphql`
  mutation useSetMachineUseMutation($input: SetMachineUseInput!) {
    setMachineUse(input: $input) {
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

/** The title of every refused or failed change of a device's primary user, made on the device's own page. */
export const SET_DEVICE_FAILED = 'Could not change the device';

const DONE = {
  [FreeMachineUse.SPARE]: { title: 'Marked as spare', text: (name: string) => `${name} waits for a person now.` },
  [FreeMachineUse.SHARED]: {
    title: 'Marked as shared',
    text: (name: string) => `${name} is shared on purpose: nobody's, and not offered as a spare.`,
  },
} satisfies Record<FreeMachineUse, { title: string; text: (name: string) => string }>;

export function useSetMachineUse(device: { machineId: string; name: string }): {
  setUse: (use: FreeMachineUse) => void;
  setting: boolean;
} {
  const { toast } = useToast();
  const [commit, isSetting] = useMutation<SetMachineUseMutationType>(setMachineUseMutation);
  const setUse = (use: FreeMachineUse) => {
    commit({
      variables: { input: { machineId: device.machineId, use } },
      onCompleted: ({ setMachineUse: { userErrors } }) => {
        if (userErrors.length > 0) {
          toast({
            title: SET_DEVICE_FAILED,
            description: primaryUserErrorsDescription(userErrors),
            variant: 'destructive',
          });
          return;
        }
        toast({ title: DONE[use].title, description: DONE[use].text(device.name), variant: 'success' });
      },
      onError: error => {
        toast({
          title: SET_DEVICE_FAILED,
          description: getRelayErrorMessage(error, 'Try again in a moment.'),
          variant: 'destructive',
        });
      },
    });
  };
  return { setUse, setting: isSetting };
}
