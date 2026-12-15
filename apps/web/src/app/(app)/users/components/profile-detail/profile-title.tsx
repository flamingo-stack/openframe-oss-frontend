'use client';

import { PenEditIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { FloatingTooltip, type PageActionButton, Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { profileTitle_profile$data, profileTitle_profile$key } from '@/__generated__/profileTitle_profile.graphql';
import { routes } from '@/lib/routes';
import { deprovisionedSinceLabel, deprovisionedTag } from '../../utils/profile-presentation';
import { type ActionAccount, readOnlyAdornment, UserTitle } from '../user-detail/user-detail-header';
import { ProfileTitleWithActions } from './profile-title-with-actions';
import { useRemoveContact } from './use-remove-contact';

const profileTitleFragment = graphql`
  fragment profileTitle_profile on Profile {
    id
    displayName
    jobTitle
    deprovisionedSince
    linkedAccounts {
      id
    }
  }
`;

/** The Deprovisioned mark (CONTRACT.md 0.12 §2): every directory account of the person is deprovisioned or gone. */
function deprovisionedMark(profile: profileTitle_profile$data): ReactNode {
  if (!profile.deprovisionedSince) return null;
  const tag = deprovisionedTag();
  return (
    <FloatingTooltip content={deprovisionedSinceLabel(profile.deprovisionedSince)} as="span">
      <Tag label={tag.label} variant={tag.variant} />
    </FloatingTooltip>
  );
}

export const EDIT_PROFILE_LABEL = 'Edit Profile';

/**
 * The person's title: the name over the job title, the Deprovisioned mark, Edit Profile (what OpenFrame keeps of the
 * person, CONTRACT.md 0.12 §1), and Suspend and Edit User for the directory account the page is on (§7). A contact (no
 * directory link in any state) has Remove Contact in the "…" menu.
 */
export function ProfileTitle({
  profile: profileKey,
  account,
}: {
  profile: profileTitle_profile$key;
  account: ActionAccount | null;
}) {
  const router = useRouter();
  const profile = useFragment(profileTitleFragment, profileKey);
  const { menuActions, confirmation } = useRemoveContact(
    { id: profile.id, name: profile.displayName },
    profile.linkedAccounts.length === 0,
  );
  const subtitle = profile.jobTitle ?? undefined;
  const editProfile: PageActionButton = {
    label: EDIT_PROFILE_LABEL,
    variant: 'outline',
    icon: <PenEditIcon className="h-5 w-5" />,
    // A client-side push, not `href`: the save returns with `router.back()` onto the store it has just updated.
    onClick: () => router.push(routes.users.edit(profile.id)),
  };
  if (account) {
    return (
      <ProfileTitleWithActions
        title={profile.displayName}
        subtitle={subtitle}
        adornment={<TitleMarks marks={[deprovisionedMark(profile), readOnlyAdornment(account)]} />}
        account={account}
        profileActions={[editProfile]}
        menuActions={menuActions}
        confirmation={confirmation}
      />
    );
  }
  return (
    <>
      <UserTitle
        title={profile.displayName}
        subtitle={subtitle}
        adornment={<TitleMarks marks={[deprovisionedMark(profile)]} />}
        actions={[editProfile]}
        menuActions={menuActions}
      />
      {confirmation}
    </>
  );
}

function TitleMarks({ marks }: { marks: readonly ReactNode[] }) {
  const shown = marks.filter(Boolean);
  if (shown.length === 0) return null;
  return <span className="flex items-center gap-[var(--spacing-system-xs)]">{shown}</span>;
}
