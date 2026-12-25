'use client';

import { graphql, useMutation } from 'react-relay';
import type { useClearPrimaryUserMutation as ClearPrimaryUserMutationType } from '@/__generated__/useClearPrimaryUserMutation.graphql';
import { useRefreshProfile } from '@/app/(app)/users/components/profile-detail/use-refresh-profile';
import { primaryUserErrorsDescription } from '@/app/(app)/users/utils/primary-user-presentation';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';

/** `clearMachinePrimaryUser`: the device becomes a spare; the directory's user does not come back (O4). */
const clearPrimaryUserMutation = graphql`
  mutation useClearPrimaryUserMutation($input: MachineIdInput!) {
    clearMachinePrimaryUser(input: $input) {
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

interface ClearPrimaryUser {
  machineId: string;
  /** Whose device it was; null when the caller does not know them. */
  personId: string | null;
  onCleared: () => void;
  /** Refused or failed: the reason, in words for a toast. */
  onFailed: (reason: string) => void;
}

/**
 * Takes a device from its primary user, from the device's page or the person's. The payload holds the device as it is
 * now; the person's list of devices (their page, a ticket's suggestions) does not come with it, so the person is read
 * again, after a refusal too: it says the page was behind.
 */
export function useClearPrimaryUser(): { clear: (change: ClearPrimaryUser) => void; clearing: boolean } {
  const refreshProfile = useRefreshProfile();
  const [commit, isClearing] = useMutation<ClearPrimaryUserMutationType>(clearPrimaryUserMutation);

  const clear = ({ machineId, personId, onCleared, onFailed }: ClearPrimaryUser) => {
    commit({
      variables: { input: { machineId } },
      onCompleted: ({ clearMachinePrimaryUser: { userErrors } }) => {
        if (personId) refreshProfile(personId);
        markListChanged('directoryUsers');
        if (userErrors.length > 0) onFailed(primaryUserErrorsDescription(userErrors));
        else onCleared();
      },
      onError: error => onFailed(getRelayErrorMessage(error, 'Try again in a moment.')),
    });
  };
  return { clear, clearing: isClearing };
}
