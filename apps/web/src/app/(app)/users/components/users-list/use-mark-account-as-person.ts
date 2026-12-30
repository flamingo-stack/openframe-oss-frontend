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
        notAPerson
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

/** The menu item on a Left out row and on the person's page (Figma "IAM" 1.5, 3.16); the texts that point to it name it so. */
export const MARK_AS_PERSON_LABEL = 'Move to Users';

const MARK_FAILED = 'Could not move this account to Users';

/** A Left out account as the action takes it. */
export interface LeftOutAccountRef {
  id: string;
  /** The directory it is in, which a refusal names (Figma "IAM" 10.1). */
  system: string;
}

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
 * Move to Users (CONTRACT.md 0.12 §1, `markAccountAsPerson`), on a Left out row: the account gets a profile and is
 * linked to it, or is linked to the profile its verified address already belongs to; either way the person is on the
 * Users list and the row leaves Left out. Not asked first: nothing is lost, and Not a person takes it back.
 *
 * Every answer marks the Users list changed, so the lists read again: after a refusal too, as the account was decided
 * elsewhere (made a person, deleted in the directory) and the row is no longer what it showed.
 *
 * Each row waits for its own answer only: a technician can go on down the list while one is on its way.
 *
 * `onAnswered` is for a screen that shows the person rather than the list: called after every answer of the server. The
 * answer's `notAPerson` is for that screen too: its status and menu change at once, before it has read the rest again.
 */
export function useMarkAccountAsPerson(onAnswered?: () => void): {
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

  const markAsPerson = ({ id: directoryAccountId, system }: LeftOutAccountRef) => {
    if (markingIds.has(directoryAccountId)) return;
    setMarkingIds(current => new Set(current).add(directoryAccountId));
    commit({
      variables: { input: { directoryAccountId } },
      onCompleted: ({ markAccountAsPerson: { profile, userErrors } }) => {
        settle(directoryAccountId);
        markListChanged('directoryUsers');
        onAnswered?.();
        if (profile && userErrors.length === 0) {
          toast({
            title: 'Moved to Users',
            description: markedDescription(profile),
            variant: 'success',
          });
          return;
        }
        toast(decisionRefusalToast(MARK_FAILED, userErrors, system));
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
