'use client';

import { graphql, useFragment } from 'react-relay';
import type { profileOverviewTab_profile$key } from '@/__generated__/profileOverviewTab_profile.graphql';
import { isLiveAccount } from '../../utils/person-presentation';
import { OverviewContactCard } from './overview-contact-card';
import { OverviewDirectoryCard, readDirectoryCardAccount } from './overview-directory-card';
import { OverviewSummaryCard } from './overview-summary-card';

const profileOverviewTabFragment = graphql`
  fragment profileOverviewTab_profile on Profile {
    deprovisionedSince
    notAPerson
    directoryAccounts {
      ...overviewDirectoryCard_account
    }
    ...overviewContactCard_profile
    ...overviewSummaryCard_profile
  }
`;

/**
 * The Overview of a person (Figma IAM, 3.1, 3.6, 3.12, 4.3, 7.1): the contact and a card per directory they live in,
 * beside the summary from `content-lg`; one column below it, in the same order. Someone deleted everywhere, or marked
 * not a person, has no directory card. Null while the person is read.
 */
export function ProfileOverviewTab({
  profile: profileKey,
}: {
  profile: profileOverviewTab_profile$key | null | undefined;
}) {
  const profile = useFragment(profileOverviewTabFragment, profileKey);
  const accounts =
    profile && !profile.deprovisionedSince && !profile.notAPerson
      ? profile.directoryAccounts.map(readDirectoryCardAccount).filter(isLiveAccount)
      : [];
  return (
    <div className="grid grid-cols-1 items-start gap-x-[var(--spacing-system-l)] gap-y-[var(--spacing-system-xsf)] pt-[var(--spacing-system-m)] content-lg:grid-cols-2">
      {/* A contact with nothing but a name has no card here: the summary takes the first column. */}
      <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xsf)] empty:hidden">
        <OverviewContactCard profile={profile} />
        {accounts.map(account => (
          <OverviewDirectoryCard
            key={account.id}
            account={account}
            shared={accounts.some(other => other.id !== account.id && other.source === account.source)}
          />
        ))}
      </div>
      <OverviewSummaryCard profile={profile} />
    </div>
  );
}
