'use client';

import { UserMinusIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ActionsMenuGroup } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { type ReactNode, useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useMarkNotAPersonMutation as MarkNotAPersonMutationType } from '@/__generated__/useMarkNotAPersonMutation.graphql';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { LinkedAccountState } from '@/generated/schema-enums';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { decisionRefusalToast } from '../../utils/identity-decisions';
import { useRefreshProfile } from './use-refresh-profile';

const markNotAPersonMutation = graphql`
  mutation useMarkNotAPersonMutation($input: ProfileIdInput!) {
    markProfileNotAPerson(input: $input) {
      profile {
        ...profilePage_profile
      }
      userErrors {
        code
        message
        field
      }
    }
  }
`;

export const NOT_A_PERSON_LABEL = 'Not a Person';

const MARK_FAILED = 'Could not mark this as not a person';

/**
 * Whether Not a person may be offered: a profile not marked yet, with a directory link that was not unlinked by hand
 * (the backend refuses a contact and a person whose links were all unlinked, NOT_A_CONTACT).
 */
export function canMarkNotAPerson(profile: {
  notAPerson: boolean;
  linkedAccounts: readonly { state: string }[];
}): boolean {
  return !profile.notAPerson && profile.linkedAccounts.some(link => link.state !== LinkedAccountState.UNLINKED);
}

/** The confirmation's words: what leaves, where its accounts go, how it is taken back, and where it is recorded. */
export function notAPersonDescription(name: string): string {
  return (
    `${name} leaves the Users list, and its directory accounts show under Left out as marked not a person. The sync ` +
    'does not make them a person again; This is a person on one of them takes it back. Recorded in Access changes ' +
    'with your name.'
  );
}

/**
 * Not a person (CONTRACT.md 0.12 §1, `markProfileNotAPerson`): in the title's "…" menu, asked before it is done. Offered
 * only to a profile with a directory link that was not unlinked by hand (`markable`): the backend refuses a contact and
 * a person whose links were all unlinked (NOT_A_CONTACT). The answer's profile carries the mark, so the page shows it at
 * once; a profile someone else already marked comes back marked, with no error. A refusal reads the person again.
 */
export function useMarkNotAPerson(
  profile: { id: string; name: string },
  markable: boolean,
): { menuActions: ActionsMenuGroup[]; confirmation: ReactNode } {
  const { toast } = useToast();
  const refreshProfile = useRefreshProfile();
  const [commit, isMarking] = useMutation<MarkNotAPersonMutationType>(markNotAPersonMutation);
  const [confirming, setConfirming] = useState(false);

  if (!markable) return { menuActions: [], confirmation: null };

  const mark = () => {
    commit({
      variables: { input: { id: profile.id } },
      onCompleted: ({ markProfileNotAPerson: { profile: marked, userErrors } }) => {
        setConfirming(false);
        markListChanged('directoryUsers');
        if (marked && userErrors.length === 0) {
          toast({
            title: 'Marked not a person',
            description: `${profile.name} is off the Users list. Its accounts are under Left out.`,
            variant: 'success',
          });
          return;
        }
        refreshProfile(profile.id);
        toast(decisionRefusalToast(MARK_FAILED, userErrors));
      },
      onError: error => {
        toast({
          title: MARK_FAILED,
          description: getRelayErrorMessage(error, 'Try again in a moment.'),
          variant: 'destructive',
        });
      },
    });
  };

  return {
    menuActions: [
      {
        items: [
          {
            id: 'not-a-person',
            label: NOT_A_PERSON_LABEL,
            icon: <UserMinusIcon className="h-5 w-5 text-ods-text-secondary" />,
            disabled: isMarking,
            onClick: () => setConfirming(true),
          },
        ],
      },
    ],
    confirmation: (
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Mark ${profile.name} as not a person?`}
        description={notAPersonDescription(profile.name)}
        confirmLabel={NOT_A_PERSON_LABEL}
        variant="warning"
        isPending={isMarking}
        onConfirm={mark}
      />
    ),
  };
}
