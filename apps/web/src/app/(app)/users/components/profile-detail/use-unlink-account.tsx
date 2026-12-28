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
  /** The account still lives in its directory, so unlinked it is a Left out row; a deleted one is nowhere. */
  live: boolean;
}

/**
 * Whether Unlink is offered on a link: one not unlinked yet, of a profile not marked Not a person. Plain values, read
 * by the caller from its own fragment.
 */
export function canUnlink(notAPerson: boolean, linkState: string): boolean {
  return !notAPerson && linkState !== LinkedAccountState.UNLINKED;
}

/** The account by the name it signs in with, or by its directory when it has none. */
const accountWords = (target: UnlinkTarget) => target.signInName ?? `The ${linkedSystemName(target.system)} account`;

/** The confirmation's words (Figma IAM, 3.7): where the account goes, that the sync leaves it there, and who stays. */
export function unlinkDescription(target: UnlinkTarget, name: string): string {
  const leftOut = target.live ? " It moves to Left out, and the sync won't link it again." : '';
  return `${accountWords(target)} will no longer be linked to ${name}.${leftOut} ${name} stays in Users.`;
}

/** The toast's words once it is done (3.8). */
export function unlinkedDescription(target: UnlinkTarget, name: string): string {
  return target.live
    ? `${accountWords(target)} is now in Left out, and the sync won't link it to ${name} again.`
    : `${accountWords(target)} is no longer linked to ${name}.`;
}

/**
 * Unlink (CONTRACT.md 0.12 §1, `unlinkDirectoryAccount`), on a linked account of Accounts and Devices, asked before
 * it is done. The answer's profile carries the link as unlinked, so the tab shows it at once; the person stays, with every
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
            description: unlinkedDescription(chosen, profile.name),
            variant: 'success',
          });
          return;
        }
        refreshProfile(profile.id);
        toast(decisionRefusalToast(UNLINK_FAILED, userErrors, chosen.system));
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
        title="Unlink Account"
        description={target ? unlinkDescription(target, profile.name) : ''}
        confirmLabel={UNLINK_LABEL}
        variant="default"
        isPending={isUnlinking}
        onConfirm={() => {
          if (target) unlink(target);
        }}
      />
    ),
  };
}
