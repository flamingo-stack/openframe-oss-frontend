'use client';

import { UserXmarkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { type ReactNode, useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useMarkNotAPersonMutation as MarkNotAPersonMutationType } from '@/__generated__/useMarkNotAPersonMutation.graphql';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { LinkedAccountState } from '@/generated/schema-enums';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { decisionRefusalToast } from '../../utils/identity-decisions';
import { directoryNames } from '../../utils/person-presentation';
import { machineName } from '../../utils/primary-user-presentation';
import { isLiveLink } from '../../utils/profile-presentation';
import { MARK_AS_PERSON_LABEL } from '../users-list/use-mark-account-as-person';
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

/** The menu item, its window and its button (Figma IAM, 3.4, 3.11). */
export const NOT_A_PERSON_LABEL = 'Move to Left Out';

const MARK_FAILED = 'Could not move this to Left out';

/**
 * Whether Not a person may be offered: a profile not marked yet, with a directory link that was not unlinked by hand
 * (the backend refuses a contact and a person whose links were all unlinked, NOT_A_CONTACT).
 */
export function canMarkNotAPerson(notAPerson: boolean, linkStates: readonly string[]): boolean {
  return !notAPerson && linkStates.some(state => state !== LinkedAccountState.UNLINKED);
}

/** What happens to the profile and its accounts; `systems` has one entry per account still in its directory. */
export function notAPersonDescription(name: string, systems: readonly string[]): string {
  if (systems.length === 0) return `${name} leaves Users.`;
  const accounts = systems.length === 1 ? 'account moves' : 'accounts move';
  return `${name} leaves Users, and its ${directoryNames(systems)} ${accounts} to Left out.`;
}

/**
 * What it costs and how it is taken back: the profile's devices, which lose their primary user, and the Left out row's
 * button by the name the list gives it. A profile with no account left in a directory has no such row.
 */
export function notAPersonNote(deviceNames: readonly string[], hasLeftOutRow: boolean): string {
  const [first, second] = deviceNames;
  const devices =
    deviceNames.length > 2
      ? `${first} and ${deviceNames.length - 1} more devices`
      : [first, second].filter(Boolean).join(' and ');
  return [
    devices && `${devices} will have no primary user.`,
    hasLeftOutRow && `To undo, open Left out and use “${MARK_AS_PERSON_LABEL}” on its row.`,
  ]
    .filter(Boolean)
    .join(' ');
}

interface MarkedProfile {
  id: string;
  name: string;
  linkedAccounts: readonly { readonly system: string; readonly state: string }[];
  devices: readonly { readonly machine: Parameters<typeof machineName>[0] }[];
}

/**
 * Move to Left Out (CONTRACT.md 0.12 §1, `markProfileNotAPerson`; Figma IAM, 3.4 and 3.11): in the title's "…" menu,
 * asked before it is done. Offered only to a profile with a directory link that was not unlinked by hand (`markable`):
 * the backend refuses a contact and a person whose links were all unlinked (NOT_A_CONTACT). The answer's profile carries
 * the mark, so the page shows it at once; a profile someone else already marked comes back marked, with no error. A
 * refusal reads the person again.
 */
export function useMarkNotAPerson(
  profile: MarkedProfile,
  markable: boolean,
): { menuItems: ActionsMenuItem[]; confirmation: ReactNode } {
  const { toast } = useToast();
  const refreshProfile = useRefreshProfile();
  const [commit, isMarking] = useMutation<MarkNotAPersonMutationType>(markNotAPersonMutation);
  const [confirming, setConfirming] = useState(false);

  if (!markable) return { menuItems: [], confirmation: null };

  const mark = () => {
    commit({
      variables: { input: { id: profile.id } },
      onCompleted: ({ markProfileNotAPerson: { profile: marked, userErrors } }) => {
        setConfirming(false);
        markListChanged('directoryUsers');
        if (marked && userErrors.length === 0) {
          toast({
            title: 'Moved to Left out',
            description: `${profile.name} is no longer in Users.`,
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

  const systems = profile.linkedAccounts.filter(link => isLiveLink(link.state)).map(link => link.system);
  const note = notAPersonNote(
    profile.devices.map(({ machine }) => machineName(machine)),
    systems.length > 0,
  );

  return {
    menuItems: [
      {
        id: 'not-a-person',
        label: NOT_A_PERSON_LABEL,
        description: 'For shared mailboxes, devices and service accounts.',
        icon: <UserXmarkIcon className="h-5 w-5 text-ods-text-secondary" />,
        disabled: isMarking,
        onClick: () => setConfirming(true),
      },
    ],
    confirmation: (
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={NOT_A_PERSON_LABEL}
        description={notAPersonDescription(profile.name, systems)}
        extraContent={note ? <p className="text-ods-text-secondary text-h6">{note}</p> : undefined}
        confirmLabel={NOT_A_PERSON_LABEL}
        variant="default"
        isPending={isMarking}
        onConfirm={mark}
      />
    ),
  };
}
