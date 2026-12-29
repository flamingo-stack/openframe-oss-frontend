import { graphql, useFragment } from 'react-relay';
import type { deprovisionedNotice_profile$key } from '@/__generated__/deprovisionedNotice_profile.graphql';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { deletedNotice, isKeptLink } from '../../utils/person-presentation';

const deprovisionedNoticeFragment = graphql`
  fragment deprovisionedNotice_profile on Profile {
    displayName
    deprovisionedSince
    linkedAccounts {
      system
      state
    }
  }
`;

/** Between the title and the tabs of a person deleted from every directory they were in (Figma IAM, 3.6). */
export function DeprovisionedNotice({ profile: profileKey }: { profile: deprovisionedNotice_profile$key }) {
  const profile = useFragment(deprovisionedNoticeFragment, profileKey);
  if (!profile.deprovisionedSince) return null;
  const notice = deletedNotice({
    name: profile.displayName,
    since: profile.deprovisionedSince,
    systems: profile.linkedAccounts.filter(link => isKeptLink(link.state)).map(link => link.system),
  });
  return (
    <div className="mb-[var(--spacing-system-l)]">
      <AttentionAlert variant="info" title={notice.title} description={notice.restore} />
    </div>
  );
}
