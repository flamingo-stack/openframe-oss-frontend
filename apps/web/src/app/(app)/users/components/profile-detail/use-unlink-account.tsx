'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { type ReactNode, useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useUnlinkAccountMutation as UnlinkAccountMutationType } from '@/__generated__/useUnlinkAccountMutation.graphql';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { LinkedAccountState } from '@/generated/schema-enums';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { decisionRefusalToast } from '../../utils/identity-decisions';
import { linkedSystemName } from '../../utils/profile-presentation';
import { useRefreshProfile } from './use-refresh-profile';

const unlinkAccountMutation = graphql`
  mutation useUnlinkAccountMutation($input: UnlinkDirectoryAccountInput!) {
    unlinkDirectoryAccount(input: $input) {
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

export const UNLINK_LABEL = 'Unlink';

const UNLINK_FAILED = 'Could not unlink the account';

/** A linked account as Unlink names it. */
export interface UnlinkTarget {
  linkedAccountId: string;
  system: string;
  signInName: string | null;
}

/**
 * Whether Unlink is offered on a link: one not unlinked yet, of a profile not marked Not a person. Plain values, read
 * by the caller from its own fragment.
 */
export function canUnlink(notAPerson: boolean, linkState: string): boolean {
  return !notAPerson && linkState !== LinkedAccountState.UNLINKED;
}

/**
 * The confirmation's words (F22, F130): the account stays in its directory; what OpenFrame drops (the link and its
 * stored key); where the account goes (Left out, unlinked by hand, never linked again by the sync); that the person
 * stays on the Users list; and where it is recorded.
 */
export function unlinkDescription(target: UnlinkTarget, name: string): string {
  const system = linkedSystemName(target.system);
  const account = target.signInName ? `${system} account ${target.signInName}` : `${system} account`;
  return (
    `The ${account} stays in ${system}. OpenFrame drops its link to ${name} and the stored key, the account shows ` +
    `under Left out as unlinked by hand, and the sync never links it again. ${name} stays on the Users list. ` +
    'Recorded in Access changes with your name.'
  );
}

/**
 * Unlink (CONTRACT.md 0.12 §1, `unlinkDirectoryAccount`), on a linked account of the Accounts tab, asked before it is
 * done. The answer's profile carries the link as unlinked, so the tab shows it at once; the person stays, with every
 * field editable after the last unlink. A link someone else already unlinked reads as already decided, and the person
 * is read again to show it.
 */
export function useUnlinkAccount(profile: { id: string; name: string }): {
  requestUnlink: (target: UnlinkTarget) => void;
  unlinking: boolean;
  confirmation: ReactNode;
} {
  const { toast } = useToast();
  const refreshProfile = useRefreshProfile();
  const [commit, isUnlinking] = useMutation<UnlinkAccountMutationType>(unlinkAccountMutation);
  const [target, setTarget] = useState<UnlinkTarget | null>(null);

  const unlink = (chosen: UnlinkTarget) => {
    commit({
      variables: { input: { linkedAccountId: chosen.linkedAccountId } },
      onCompleted: ({ unlinkDirectoryAccount: { profile: updated, userErrors } }) => {
        setTarget(null);
        markListChanged('directoryUsers');
        if (updated && userErrors.length === 0) {
          toast({
            title: 'Account unlinked',
            description: `The ${linkedSystemName(chosen.system)} account is under Left out now. ${profile.name} stays on the Users list.`,
            variant: 'success',
          });
          return;
        }
        refreshProfile(profile.id);
        toast(decisionRefusalToast(UNLINK_FAILED, userErrors));
      },
      onError: error => {
        toast({
          title: UNLINK_FAILED,
          description: getRelayErrorMessage(error, 'Try again in a moment.'),
          variant: 'destructive',
        });
      },
    });
  };

  return {
    requestUnlink: setTarget,
    unlinking: isUnlinking,
    confirmation: (
      <ConfirmDialog
        open={target !== null}
        onOpenChange={open => {
          if (!open) setTarget(null);
        }}
        title={target ? `Unlink ${linkedSystemName(target.system)} from ${profile.name}?` : ''}
        description={target ? unlinkDescription(target, profile.name) : ''}
        confirmLabel={UNLINK_LABEL}
        variant="destructive"
        isPending={isUnlinking}
        onConfirm={() => {
          if (target) unlink(target);
        }}
      />
    ),
  };
}
