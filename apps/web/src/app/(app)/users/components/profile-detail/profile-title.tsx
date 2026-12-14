'use client';

import { FloatingTooltip, Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { profileTitle_profile$data, profileTitle_profile$key } from '@/__generated__/profileTitle_profile.graphql';
import { deprovisionedSinceLabel, deprovisionedTag } from '../../utils/profile-presentation';
import { type ActionAccount, readOnlyAdornment, UserTitle, useAccountActions } from '../user-detail/user-detail-header';

const profileTitleFragment = graphql`
  fragment profileTitle_profile on Profile {
    displayName
    jobTitle
    deprovisionedSince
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

/**
 * The person's title: the name over the job title, the Deprovisioned mark, and Suspend and Edit User for the directory
 * account the page is on (CONTRACT.md 0.12 §7). A contact has no directory account to suspend or edit; Edit on a contact
 * is its own ticket (17tkuw6e7vy).
 */
export function ProfileTitle({
  profile: profileKey,
  account,
}: {
  profile: profileTitle_profile$key;
  account: ActionAccount | null;
}) {
  const profile = useFragment(profileTitleFragment, profileKey);
  if (account) return <ProfileTitleWithActions profile={profile} account={account} />;
  return (
    <UserTitle
      title={profile.displayName}
      subtitle={profile.jobTitle ?? undefined}
      adornment={<TitleMarks marks={[deprovisionedMark(profile)]} />}
    />
  );
}

function ProfileTitleWithActions({ profile, account }: { profile: profileTitle_profile$data; account: ActionAccount }) {
  const { actions, selector, confirmation } = useAccountActions(account, profile.displayName);
  return (
    <>
      <UserTitle
        title={profile.displayName}
        subtitle={profile.jobTitle ?? undefined}
        adornment={<TitleMarks marks={[deprovisionedMark(profile), readOnlyAdornment(account)]} />}
        actions={actions}
        selector={selector.length > 0 ? selector : undefined}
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
