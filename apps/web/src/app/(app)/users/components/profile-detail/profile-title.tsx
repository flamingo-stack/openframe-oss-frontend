'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { FloatingTooltip, Tag, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { graphql, useFragment } from 'react-relay';
import type { profileTitle_profile$key } from '@/__generated__/profileTitle_profile.graphql';
import { useTitleSkeletonLines } from '@/app/components/shared';
import { PENDING_PAGE_MENU } from '@/app/components/shared/row-menu-pending';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { isContact, personSubtitle } from '../../utils/person-presentation';
import { deprovisionedSinceLabel, deprovisionedTag } from '../../utils/profile-presentation';
import { accountAddress } from '../../utils/user-presentation';
import { EDIT_USER_ACTION, toActionAccount, USER_DETAIL_TITLE } from '../user-detail/user-detail-header';
import { useAccountMenuItems } from './use-account-menu-items';
import { canMarkNotAPerson, useMarkNotAPerson } from './use-mark-not-a-person';
import { accountToMove, useMoveToUsers } from './use-move-to-users';
import { usePersonMenuItems } from './use-person-menu-items';
import { useRemoveContact } from './use-remove-contact';

const profileTitleFragment = graphql`
  fragment profileTitle_profile on Profile {
    id
    displayName
    jobTitle
    email
    deprovisionedSince
    notAPerson
    customers {
      name
    }
    devices {
      machine {
        machineId
        nickname
        displayName
        hostname
      }
    }
    directoryAccounts {
      id
      source
      sourceId
      status
      email
      signInName
      ...userDetailHeader_actionAccount
    }
    linkedAccounts {
      id
      system
      externalKey
      state
    }
  }
`;

/** A person's name runs past a phone's title line more often than not. */
const TITLE_SKELETON_LINES = { phone: 2, md: 1, lg: 1 } as const;

export const EDIT_CONTACT_LABEL = 'Edit Contact';

const LOADING_ACTIONS = [EDIT_USER_ACTION];

/** The title while the person is read: the menu and the button are there, inert, as nearly every person has both. */
function PendingTitle() {
  const titleSkeletonLines = useTitleSkeletonLines(TITLE_SKELETON_LINES);
  const handleBack = useSafeBack(routes.users.list);
  return (
    <TitleBlock
      title={USER_DETAIL_TITLE}
      loading
      loadingActions
      actionsVariant="menu-primary"
      actions={LOADING_ACTIONS}
      menuActions={PENDING_PAGE_MENU}
      subtitleRow="while-loading"
      titleSkeletonLines={titleSkeletonLines}
      backButton={{ label: 'Back', onClick: handleBack }}
    />
  );
}

/**
 * The person's title (Figma IAM, 3.1, 3.6, 7.1): the name, the job title and customer under it, the Deprovisioned mark,
 * the "…" menu (3.4, 3.16, 7.3) and one button, Edit User or Edit Contact, which opens what OpenFrame keeps of the person.
 * Null while the person is read.
 */
export function ProfileTitle({ profile }: { profile: profileTitle_profile$key | null }) {
  if (useLoadingScope() || !profile) return <PendingTitle />;
  return <PersonTitle profile={profile} />;
}

function PersonTitle({ profile: profileKey }: { profile: profileTitle_profile$key }) {
  const router = useRouter();
  const handleBack = useSafeBack(routes.users.list);
  const profile = useFragment(profileTitleFragment, profileKey);
  // These actions write the person, a Cloud tenants record (RBAC): drawn disabled with the reason without its Manage.
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  const contact = isContact(profile.linkedAccounts);
  const person = usePersonMenuItems(profile);
  const accounts = useAccountMenuItems(
    profile.directoryAccounts.map(account => ({ ...toActionAccount(account), address: accountAddress(account) })),
    profile.displayName,
  );
  const notAPerson = useMarkNotAPerson(
    { id: profile.id, name: profile.displayName, linkedAccounts: profile.linkedAccounts, devices: profile.devices },
    canMarkNotAPerson(
      profile.notAPerson,
      profile.linkedAccounts.map(link => link.state),
    ),
  );
  const moveToUsers = useMoveToUsers(profile.id, accountToMove(profile));
  const removeContact = useRemoveContact({ id: profile.id, name: profile.displayName }, contact);
  const items = [
    ...person,
    ...accounts.suspend,
    ...accounts.edit,
    ...[...notAPerson.menuItems, ...moveToUsers, ...removeContact.menuItems].map(item => ({
      ...item,
      requires: manage,
    })),
  ];

  return (
    <>
      <TitleBlock
        title={profile.displayName}
        subtitle={personSubtitle(profile.jobTitle, profile.customers)}
        titleAdornment={
          profile.deprovisionedSince ? (
            <FloatingTooltip content={deprovisionedSinceLabel(profile.deprovisionedSince)} as="span">
              {/* Grey in the page title by design; the owner's red is the status column's. */}
              <Tag label={deprovisionedTag().label} variant="grey" />
            </FloatingTooltip>
          ) : undefined
        }
        actionsVariant="menu-primary"
        actions={[
          {
            ...EDIT_USER_ACTION,
            ...(contact && { label: EDIT_CONTACT_LABEL }),
            // A client-side push, not `href`: the save returns with `router.back()` onto the store it has just updated.
            onClick: () => router.push(routes.users.edit(profile.id)),
            requires: manage,
          },
        ]}
        menuActions={items.length > 0 ? [{ items }] : undefined}
        backButton={{ label: 'Back', onClick: handleBack }}
      />
      {accounts.confirmation}
      {notAPerson.confirmation}
      {removeContact.confirmation}
    </>
  );
}
