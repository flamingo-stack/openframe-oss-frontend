'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type {
  JoinProfilesInput,
  useJoinProfilesMutation as JoinProfilesMutationType,
} from '@/__generated__/useJoinProfilesMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { joinRefusalMessage, refusalNeedsNewPreview } from './join-presentation';

// The kept profile comes back with what the user page reads, so the page it returns to shows the joined person
// without a second read (CONTRACT.md 0.12 §1: the Joined step reads the returned profile, F125).
const joinProfilesMutation = graphql`
  mutation useJoinProfilesMutation($input: JoinProfilesInput!) {
    joinProfiles(input: $input) {
      profile {
        id
        displayName
        ...profilePage_profile
      }
      foldedId
      userErrors {
        code
        message
      }
    }
  }
`;

export const JOIN_FAILED = 'Could not join the profiles';

/** A join that landed: the profile that stays, as the API returned it. */
export interface JoinedProfiles {
  keptId: string;
  keptName: string;
  foldedId: string;
}

/**
 * `joinProfiles` (CONTRACT.md 0.12 §1): one click, one transaction. A refusal comes back in `userErrors` with the
 * backend's working message (§4), shown under Join and in a toast; nothing was written. A refusal that means the
 * preview is out of date (`JOIN_CHANGED_MEANWHILE`, a profile folded or gone meanwhile) asks for a new preview.
 */
export function useJoinProfiles({
  onJoined,
  onStalePreview,
}: {
  onJoined: (joined: JoinedProfiles) => void;
  onStalePreview: () => void;
}) {
  const { toast } = useToast();
  const [commit, isJoining] = useMutation<JoinProfilesMutationType>(joinProfilesMutation);
  const [refusal, setRefusal] = useState<string | null>(null);

  const join = (input: JoinProfilesInput) => {
    setRefusal(null);
    commit({
      variables: { input },
      onCompleted: ({ joinProfiles: { profile, foldedId, userErrors } }) => {
        if (profile && foldedId && userErrors.length === 0) {
          // The folded profile leaves the Users list (`foldedId`), and the counts change.
          markListChanged('directoryUsers');
          toast({
            title: 'Profiles joined',
            description: `Everything moved onto ${profile.displayName}.`,
            variant: 'success',
          });
          onJoined({ keptId: profile.id, keptName: profile.displayName, foldedId });
          return;
        }
        const message = joinRefusalMessage(userErrors);
        setRefusal(message);
        toast({ title: JOIN_FAILED, description: message, variant: 'destructive' });
        if (refusalNeedsNewPreview(userErrors)) onStalePreview();
      },
      onError: error => {
        toast({
          title: JOIN_FAILED,
          description: getRelayErrorMessage(error, 'Try again in a moment.'),
          variant: 'destructive',
        });
      },
    });
  };

  return { join, isJoining, refusal };
}
