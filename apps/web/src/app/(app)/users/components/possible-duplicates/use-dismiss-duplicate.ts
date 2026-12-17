'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import { ConnectionHandler, type RecordSourceSelectorProxy } from 'relay-runtime';
import type { useDismissDuplicateMutation as DismissDuplicateMutationType } from '@/__generated__/useDismissDuplicateMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { decisionRefusalToast } from '../../utils/identity-decisions';
import type { DuplicatePair } from './possible-duplicate-pair';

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

export const NOT_THE_SAME_PERSON_HINT = 'Different people: the pair stays apart and is not suggested again.';

const DISMISS_FAILED = 'Could not keep the pair apart';

/**
 * Takes a pair off the customer's list of possible duplicates and its count. The pair's edge is found by the pair's
 * `id`; a pair the list no longer holds changes nothing, so a second answer for one pair never counts it twice.
 */
export function removeDuplicatePair(store: RecordSourceSelectorProxy, connectionId: string, pairId: string): void {
  const connection = store.get(connectionId);
  if (!connection) return;
  const node = (connection.getLinkedRecords('edges') ?? [])
    .map(edge => edge?.getLinkedRecord('node'))
    .find(record => record?.getValue('id') === pairId);
  if (!node) return;
  ConnectionHandler.deleteNode(connection, node.getDataID());
  const count = connection.getValue('totalCount');
  if (typeof count === 'number') connection.setValue(Math.max(0, count - 1), 'totalCount');
}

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
 * Not the same person (CONTRACT.md 0.12 §1, `dismissPossibleDuplicate`): the pair is never listed again. Not asked
 * first: the decision is the button's own words, and it touches neither profile. The pair leaves the list at the
 * answer, also when another technician decided it first, which reads as already decided.
 */
export function useDismissDuplicate(connectionId: string): {
  dismiss: (pair: DuplicatePair) => void;
  dismissingId: string | null;
} {
  const { toast } = useToast();
  const [commit] = useMutation<DismissDuplicateMutationType>(dismissDuplicateMutation);
  const [dismissingId, setDismissingId] = useState<string | null>(null);

  const dismiss = (pair: DuplicatePair) => {
    setDismissingId(pair.id);
    commit({
      variables: { input: { id: pair.id } },
      updater: (store, data) => {
        if (pairLeavesList(data?.dismissPossibleDuplicate)) removeDuplicatePair(store, connectionId, pair.id);
      },
      onCompleted: ({ dismissPossibleDuplicate: { dismissedId, userErrors } }) => {
        setDismissingId(null);
        if (dismissedId && userErrors.length === 0) {
          toast({
            title: 'Kept apart',
            description: `${pair.synced.name} and ${pair.handMade.name} are not suggested as the same person again.`,
            variant: 'success',
          });
          return;
        }
        toast(decisionRefusalToast(DISMISS_FAILED, userErrors));
      },
      onError: error => {
        setDismissingId(null);
        toast({
          title: DISMISS_FAILED,
          description: getRelayErrorMessage(error, 'Try again in a moment.'),
          variant: 'destructive',
        });
      },
    });
  };

  return { dismiss, dismissingId };
}
