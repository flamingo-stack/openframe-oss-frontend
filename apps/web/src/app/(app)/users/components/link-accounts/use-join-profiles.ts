'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type {
  JoinProfilesInput,
  useJoinProfilesMutation as JoinProfilesMutationType,
} from '@/__generated__/useJoinProfilesMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { joinRefusal } from './join-presentation';
import { type JoinProfile, joinedText } from './join-texts';

// The kept profile comes back with what the user page reads, so the page the join opens shows the joined person
// without a second read (CONTRACT.md 0.12 §1).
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

const NOT_JOINED_TITLE = 'Profiles not joined';

interface JoinOutcomes {
  /** The join landed: the profile that stays. */
  onJoined: (keptId: string) => void;
  /** One of the two was joined or removed meanwhile: there is no pair to join. */
  onPairGone: () => void;
  /** Refused, the pair still there: its preview is out of date. */
  onRefused: () => void;
}

/**
 * `joinProfiles` (CONTRACT.md 0.12 §1): one click, one transaction, and a toast that says how it ended. A refusal comes
 * back in `userErrors` (§4) and nothing was written.
 */
export function useJoinProfiles({ onJoined, onPairGone, onRefused }: JoinOutcomes): {
  join: (
    keep: JoinProfile,
    fold: JoinProfile,
    sides: Pick<JoinProfilesInput, 'displayNameFrom' | 'jobTitleFrom'>,
  ) => void;
  isJoining: boolean;
} {
  const { toast } = useToast();
  const [commit, isJoining] = useMutation<JoinProfilesMutationType>(joinProfilesMutation);

  return {
    isJoining,
    join: (keep, fold, sides) =>
      commit({
        variables: { input: { keepId: keep.id, foldId: fold.id, ...sides } },
        onCompleted: ({ joinProfiles: { profile, userErrors } }) => {
          if (profile && userErrors.length === 0) {
            // The folded profile leaves the Users list and the possible duplicates, and the counts change.
            markListChanged('directoryUsers');
            toast({
              title: 'Profiles joined',
              description: joinedText(keep, fold, profile.displayName),
              variant: 'success',
            });
            onJoined(profile.id);
            return;
          }
          const refusal = joinRefusal(userErrors);
          if (refusal.kind === 'gone') {
            onPairGone();
            return;
          }
          toast({ title: NOT_JOINED_TITLE, description: refusal.message, variant: 'destructive' });
          onRefused();
        },
        onError: error => {
          toast({
            title: NOT_JOINED_TITLE,
            description: getRelayErrorMessage(error, 'Try again in a moment.'),
            variant: 'destructive',
          });
        },
      }),
  };
}

/** What a pair that is gone does, wherever it is found out: a toast that says so, and the lists read again. */
export function usePairGone(): () => void {
  const { toast } = useToast();
  return () => {
    markListChanged('directoryUsers');
    toast({ title: NOT_JOINED_TITLE, description: 'One of them was already joined or removed.', variant: 'info' });
  };
}
