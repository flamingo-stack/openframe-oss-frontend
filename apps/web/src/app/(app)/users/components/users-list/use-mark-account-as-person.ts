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
        customers {
          name
        }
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

/** The menu item on a Left out row (Figma "IAM" 1.5); the texts that point to it name it by this label. */
export const MARK_AS_PERSON_LABEL = 'Mark as a Person';

const MARK_FAILED = 'Could not mark this account as a person';

/** Where the person is now: at their first customer, or a user of none (Figma "IAM" 1.6). */
function markedDescription({
  displayName,
  customers,
}: {
  displayName: string;
  customers: readonly { name: string }[];
}) {
  const [customer] = customers;
  return customer ? `${displayName} is now a user at ${customer.name}.` : `${displayName} is now a user.`;
}

/**
 * Mark as a Person (CONTRACT.md 0.12 §1, `markAccountAsPerson`), on a Left out row: the account gets a profile and is
 * linked to it, or is linked to the profile its verified address already belongs to; either way the person is on the
 * Users list and the row leaves Left out. Not asked first: nothing is lost, and Not a person takes it back.
 *
 * Every answer marks the Users list changed, so the lists read again: after a refusal too, as the account was decided
 * elsewhere (made a person, deleted in the directory) and the row is no longer what it showed.
 *
 * Each row waits for its own answer only: a technician can go on down the list while one is on its way.
 */
export function useMarkAccountAsPerson(): {
  markAsPerson: (directoryAccountId: string) => void;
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

  const markAsPerson = (directoryAccountId: string) => {
    if (markingIds.has(directoryAccountId)) return;
    setMarkingIds(current => new Set(current).add(directoryAccountId));
    commit({
      variables: { input: { directoryAccountId } },
      onCompleted: ({ markAccountAsPerson: { profile, userErrors } }) => {
        settle(directoryAccountId);
        markListChanged('directoryUsers');
        if (profile && userErrors.length === 0) {
          toast({
            title: 'Marked as a person',
            description: markedDescription(profile),
            variant: 'success',
          });
          return;
        }
        toast(decisionRefusalToast(MARK_FAILED, userErrors));
      },
      onError: error => {
        settle(directoryAccountId);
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
