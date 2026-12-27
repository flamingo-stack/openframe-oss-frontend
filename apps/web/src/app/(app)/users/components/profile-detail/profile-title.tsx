'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { PenEditIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  FloatingTooltip,
  type PageActionButton,
  Tag,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { graphql, useFragment } from 'react-relay';
import type { profileTitle_profile$key } from '@/__generated__/profileTitle_profile.graphql';
import { useTitleSkeletonLines } from '@/app/components/shared';
import { PENDING_PAGE_MENU } from '@/app/components/shared/row-menu-pending';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { isContact, personSubtitle } from '../../utils/person-presentation';
import { deprovisionedSinceLabel } from '../../utils/profile-presentation';
import { accountAddress } from '../../utils/user-presentation';
import { toActionAccount, USER_DETAIL_TITLE } from '../user-detail/user-detail-header';
import { useAccountMenuItems } from './use-account-menu-items';
import { canMarkNotAPerson, useMarkNotAPerson } from './use-mark-not-a-person';
import { useRemoveContact } from './use-remove-contact';

const profileTitleFragment = graphql`
  fragment profileTitle_profile on Profile {
    id
    displayName
    jobTitle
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
      email
      signInName
      ...userDetailHeader_actionAccount
    }
    linkedAccounts {
      id
      system
      state
    }
  }
`;

/** A person's name runs past a phone's title line more often than not. */
const TITLE_SKELETON_LINES = { phone: 2, md: 1, lg: 1 } as const;

const EDIT_ICON = <PenEditIcon className="h-5 w-5" />;

export const EDIT_USER_LABEL = 'Edit User';
export const EDIT_CONTACT_LABEL = 'Edit Contact';

const LOADING_ACTIONS: PageActionButton[] = [{ label: EDIT_USER_LABEL, variant: 'outline', icon: EDIT_ICON }];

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
 * the "…" menu (3.4, 7.3) and one button, Edit User or Edit Contact, which opens what OpenFrame keeps of the person.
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
  // Every action here writes the person, a Cloud tenants record (RBAC): drawn disabled with the reason without its Manage.
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  const contact = isContact(profile.linkedAccounts);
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
  const removeContact = useRemoveContact({ id: profile.id, name: profile.displayName }, contact);
  const items = [
    ...accounts.suspend,
    ...accounts.edit,
    ...[...notAPerson.menuItems, ...removeContact.menuItems].map(item => ({ ...item, requires: manage })),
  ];

  return (
    <>
      <TitleBlock
        title={profile.displayName}
        subtitle={personSubtitle(profile.jobTitle, profile.customers)}
        titleAdornment={
          profile.deprovisionedSince ? (
            <FloatingTooltip content={deprovisionedSinceLabel(profile.deprovisionedSince)} as="span">
              <Tag label="Deprovisioned" variant="grey" />
            </FloatingTooltip>
          ) : undefined
        }
        actionsVariant="menu-primary"
        actions={[
          {
            label: contact ? EDIT_CONTACT_LABEL : EDIT_USER_LABEL,
            variant: 'outline',
            icon: EDIT_ICON,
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
