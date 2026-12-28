'use client';

import { UserPlusIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isLiveAccount } from '../../utils/person-presentation';
import { isLiveLink } from '../../utils/profile-presentation';
import {
  type LeftOutAccountRef,
  MARK_AS_PERSON_LABEL,
  useMarkAccountAsPerson,
} from '../users-list/use-mark-account-as-person';
import { useRefreshProfile } from './use-refresh-profile';

/**
 * The account Move to Users is sent for: the mark is the whole profile's, so any one takes it off. It has to be alive
 * in its directory and still linked: the backend refuses a deleted account, and makes another profile of an unlinked
 * one. Null for a profile that is not in Left out, or has no such account.
 */
export function accountToMove(profile: {
  readonly notAPerson: boolean;
  readonly directoryAccounts: readonly {
    readonly id: string;
    readonly source: string;
    readonly sourceId: string | null | undefined;
    readonly status: string;
  }[];
  readonly linkedAccounts: readonly { readonly externalKey: string; readonly state: string }[];
}): LeftOutAccountRef | null {
  if (!profile.notAPerson) return null;
  const linkedKeys = new Set(
    profile.linkedAccounts.filter(link => isLiveLink(link.state)).map(link => link.externalKey),
  );
  const account = profile.directoryAccounts.find(
    each => isLiveAccount(each) && !!each.sourceId && linkedKeys.has(each.sourceId),
  );
  return account ? { id: account.id, system: account.source } : null;
}

/**
 * Move to Users in the title's "…" menu (Figma IAM, 3.16), for a person in Left out: the Left out row's own action, at
 * once. The person is read again after every answer: the page then shows a user, or what someone else decided first.
 */
export function useMoveToUsers(profileId: string, account: LeftOutAccountRef | null): ActionsMenuItem[] {
  const refreshProfile = useRefreshProfile();
  const { markAsPerson, markingIds } = useMarkAccountAsPerson(() => refreshProfile(profileId));
  if (!account) return [];
  return [
    {
      id: 'move-to-users',
      label: MARK_AS_PERSON_LABEL,
      icon: <UserPlusIcon className="h-5 w-5 text-ods-text-secondary" />,
      disabled: markingIds.has(account.id),
      onClick: () => markAsPerson(account),
    },
  ];
}
