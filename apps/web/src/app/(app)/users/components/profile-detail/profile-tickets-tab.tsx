import { TicketIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { graphql, useFragment } from 'react-relay';
import type { profileTicketsTab_profile$key } from '@/__generated__/profileTicketsTab_profile.graphql';
import { rawIdOfType } from '@/lib/relay-id';
import { TicketsTabTable } from '../../../tickets/components/tickets-tab-table';

const profileTicketsTabFragment = graphql`
  fragment profileTicketsTab_profile on Profile {
    id
    displayName
  }
`;

/**
 * The tickets the person raised (Figma IAM, 3.3, 7.3, 11.5; F32), by `TicketFilterInput.requesterIds` (a folded id's
 * tickets too, A23). Archived tickets stay on the archive, as on a customer's Tickets tab. Null while the person is
 * read.
 */
export function ProfileTicketsTab({
  profile: profileKey,
}: {
  profile: profileTicketsTab_profile$key | null | undefined;
}) {
  const profile = useFragment(profileTicketsTabFragment, profileKey);
  const name = profile?.displayName ?? 'the person';
  return (
    <div className="pt-[var(--spacing-system-m)]">
      <TicketsTabTable
        scope={{ requesterIds: profile ? [rawIdOfType('Profile', profile.id)] : [] }}
        gridKey="profile-raised-tickets"
        subtitle={`Tickets where ${name} is the requester.`}
        empty={{
          icon: <TicketIcon />,
          title: 'No open tickets',
          description: `Open tickets raised by ${name} show here.`,
        }}
        waiting={!profile}
        requesterView
      />
    </div>
  );
}
