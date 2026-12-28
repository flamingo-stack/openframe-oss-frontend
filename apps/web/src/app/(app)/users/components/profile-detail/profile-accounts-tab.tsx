import { graphql, useFragment } from 'react-relay';
import type { profileAccountsTab_profile$key } from '@/__generated__/profileAccountsTab_profile.graphql';
import { LinkedAccountsSection } from './linked-accounts-section';
import { ProfileDevicesSection } from './profile-devices-section';

const profileAccountsTabFragment = graphql`
  fragment profileAccountsTab_profile on Profile {
    ...linkedAccountsSection_profile
    ...profileDevicesSection_profile
  }
`;

/** Accounts and Devices (Figma IAM, 3.2, 7.2): the linked accounts over the devices. Null while the person is read. */
export function ProfileAccountsTab({
  profile: profileKey,
}: {
  profile: profileAccountsTab_profile$key | null | undefined;
}) {
  const profile = useFragment(profileAccountsTabFragment, profileKey);
  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)] pt-[var(--spacing-system-m)]">
      <LinkedAccountsSection profile={profile} />
      <ProfileDevicesSection profile={profile} />
    </div>
  );
}
