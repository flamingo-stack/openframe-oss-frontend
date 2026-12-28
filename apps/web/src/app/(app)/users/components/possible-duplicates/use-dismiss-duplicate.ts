'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation, useRelayEnvironment } from 'react-relay';
import type { useDismissDuplicateMutation as DismissDuplicateMutationType } from '@/__generated__/useDismissDuplicateMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { decisionRefusalToast } from '../../utils/identity-decisions';
import type { DuplicatePair } from './possible-duplicate-pair';
import { readDuplicateDecision } from './read-duplicate-decision';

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

const wasDismissed = (payload: DismissPayload) => !!payload.dismissedId && payload.userErrors.length === 0;

/** Someone decided the pair first (DUPLICATE_NOT_FOUND, CONTRACT.md 0.12 §4): it is no longer listed for anyone. */
const wasDecidedBefore = (payload: DismissPayload) =>
  payload.userErrors.some(error => error.code === 'DUPLICATE_NOT_FOUND');

/**
 * Not the same person (CONTRACT.md 0.12 §1, `dismissPossibleDuplicate`): the pair is never listed again, so the page
 * asks first. `onSettled` closes the question. The pair leaves the list at the answer, also when another technician
 * decided it first: then the toast says who that was, and when (Figma "IAM 20261225" 10.1).
 */
export function useDismissDuplicate(onSettled: () => void): {
  dismiss: (pair: DuplicatePair) => void;
  isDismissing: boolean;
} {
  const { toast } = useToast();
  const environment = useRelayEnvironment();
  const [commit, isDismissing] = useMutation<DismissDuplicateMutationType>(dismissDuplicateMutation);

  const announce = async (pair: DuplicatePair, payload: DismissPayload) => {
    if (wasDismissed(payload)) {
      toast({
        title: 'Kept as two profiles',
        description: "They won't be suggested as a pair again.",
        variant: 'success',
      });
      return;
    }
    const refusal = decisionRefusalToast(DISMISS_FAILED, payload.userErrors);
    const decision = wasDecidedBefore(payload) ? await readDuplicateDecision(environment, pair) : null;
    toast({ ...refusal, description: decision ?? refusal.description });
  };

  const dismiss = (pair: DuplicatePair) =>
    commit({
      variables: { input: { id: pair.id } },
      onCompleted: ({ dismissPossibleDuplicate: payload }) => {
        // The pairs, and the count on the customer's Users tab, are the server's to answer: read again.
        if (wasDismissed(payload) || wasDecidedBefore(payload)) markListChanged('directoryUsers');
        void announce(pair, payload);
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
