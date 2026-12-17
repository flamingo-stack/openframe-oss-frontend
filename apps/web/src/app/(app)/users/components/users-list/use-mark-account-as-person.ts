'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useMarkAccountAsPersonMutation as MarkAccountAsPersonMutationType } from '@/__generated__/useMarkAccountAsPersonMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { decisionRefusalToast } from '../../utils/identity-decisions';

const markAccountAsPersonMutation = graphql`
  mutation useMarkAccountAsPersonMutation($input: MarkAccountAsPersonInput!) {
    markAccountAsPerson(input: $input) {
      profile {
        id
        displayName
      }
      leftOutAccountId
      userErrors {
        code
        message
        field
      }
    }
  }
`;

export const THIS_IS_A_PERSON_LABEL = 'This Is a Person';

const MARK_FAILED = 'Could not add this person';

/** A Left out row as the decision reads it: the directory account behind the row, and its name for the toast. */
export interface LeftOutAccountRef {
  directoryAccountId: string;
  name: string;
}

/**
 * This is a person (CONTRACT.md 0.12 §1, `markAccountAsPerson`), on a Left out row: the account gets a profile and is
 * linked to it, or is linked to the profile its verified address already belongs to; either way the person is on the
 * Users list and the row leaves Left out. Not asked first: nothing is lost, and Not a person takes it back.
 *
 * Every answer marks the Users list changed, so the lists read again: after a refusal too, as the account was decided
 * elsewhere (made a person, deleted in the directory) and the row is no longer what it showed.
 *
 * Each row waits for its own answer only: a technician can go on down the list while one is on its way.
 */
export function useMarkAccountAsPerson(): {
  markAsPerson: (account: LeftOutAccountRef) => void;
  /** The directory accounts whose decision is on its way. */
  markingIds: ReadonlySet<string>;
} {
  const { toast } = useToast();
  const [commit] = useMutation<MarkAccountAsPersonMutationType>(markAccountAsPersonMutation);
  const [markingIds, setMarkingIds] = useState<ReadonlySet<string>>(() => new Set());
  const settle = (id: string) =>
    setMarkingIds(current => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });

  const markAsPerson = (account: LeftOutAccountRef) => {
    if (markingIds.has(account.directoryAccountId)) return;
    setMarkingIds(current => new Set(current).add(account.directoryAccountId));
    commit({
      variables: { input: { directoryAccountId: account.directoryAccountId } },
      onCompleted: ({ markAccountAsPerson: { profile, userErrors } }) => {
        settle(account.directoryAccountId);
        markListChanged('directoryUsers');
        if (profile && userErrors.length === 0) {
          toast({
            title: 'Added to the Users list',
            description: `${account.name} is on the Users list as ${profile.displayName}.`,
            variant: 'success',
          });
          return;
        }
        toast(decisionRefusalToast(MARK_FAILED, userErrors));
      },
      onError: error => {
        settle(account.directoryAccountId);
        toast({
          title: MARK_FAILED,
          description: getRelayErrorMessage(error, 'Try again in a moment.'),
          variant: 'destructive',
        });
      },
    });
  };

  return { markAsPerson, markingIds };
}
