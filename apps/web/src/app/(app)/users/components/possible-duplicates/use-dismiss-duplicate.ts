'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useDismissDuplicateMutation as DismissDuplicateMutationType } from '@/__generated__/useDismissDuplicateMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { decisionRefusalToast } from '../../utils/identity-decisions';

const dismissDuplicateMutation = graphql`
  mutation useDismissDuplicateMutation($input: PossibleDuplicateIdInput!) {
    dismissPossibleDuplicate(input: $input) {
      dismissedId
      userErrors {
        code
        message
        field
      }
    }
  }
`;

export const NOT_THE_SAME_PERSON_LABEL = 'Not the Same Person';

const DISMISS_FAILED = 'Could not keep the pair apart';

type DismissPayload = DismissDuplicateMutationType['response']['dismissPossibleDuplicate'];

/**
 * Whether the pair leaves the list: it was dismissed now, or someone already decided it (DUPLICATE_NOT_FOUND, CONTRACT.md
 * 0.12 §4), so it is no longer listed for anyone. Any other refusal leaves it where it is.
 */
export function pairLeavesList(payload: DismissPayload | null | undefined): boolean {
  if (!payload) return false;
  if (payload.dismissedId && payload.userErrors.length === 0) return true;
  return payload.userErrors.some(error => error.code === 'DUPLICATE_NOT_FOUND');
}

/**
 * Not the same person (CONTRACT.md 0.12 §1, `dismissPossibleDuplicate`): the pair is never listed again, so the page
 * asks first. `onSettled` closes the question. The pair leaves the list at the answer, also when another technician
 * decided it first, which reads as already decided.
 */
export function useDismissDuplicate(onSettled: () => void): {
  dismiss: (pairId: string) => void;
  isDismissing: boolean;
} {
  const { toast } = useToast();
  const [commit, isDismissing] = useMutation<DismissDuplicateMutationType>(dismissDuplicateMutation);

  const dismiss = (pairId: string) =>
    commit({
      variables: { input: { id: pairId } },
      onCompleted: ({ dismissPossibleDuplicate: payload }) => {
        // The pairs, and the count on the customer's Users tab, are the server's to answer: read again.
        if (pairLeavesList(payload)) markListChanged('directoryUsers');
        toast(
          payload.dismissedId && payload.userErrors.length === 0
            ? {
                title: 'Kept as two profiles',
                description: "They won't be suggested as a pair again.",
                variant: 'success',
              }
            : decisionRefusalToast(DISMISS_FAILED, payload.userErrors),
        );
        onSettled();
      },
      onError: error => {
        toast({
          title: DISMISS_FAILED,
          description: getRelayErrorMessage(error, 'Try again in a moment.'),
          variant: 'destructive',
        });
        onSettled();
      },
    });

  return { dismiss, isDismissing };
}
