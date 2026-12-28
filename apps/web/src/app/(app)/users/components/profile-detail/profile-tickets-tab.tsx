'use client';

import { TicketIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { graphql, useFragment } from 'react-relay';
import type { profileTicketsTab_profile$key } from '@/__generated__/profileTicketsTab_profile.graphql';
import { rawIdOfType } from '@/lib/relay-id';
import { TicketsTabTable } from '../../../tickets/components/tickets-tab-table';
import { useTicketsQuery } from '../../../tickets/hooks/use-tickets-query';
import { useTicketsTabParams } from '../../../tickets/hooks/use-tickets-tab-params';
import { useRequesterViewColumns } from '../../../tickets/requester/use-requester-view-columns';
import { LoadFailed } from './load-failed';

const profileTicketsTabFragment = graphql`
  fragment profileTicketsTab_profile on Profile {
    id
    displayName
  }
`;

/**
 * The tickets the person raised (Figma IAM, 3.3, 7.3, 11.5; F32), by `TicketFilterInput.requesterIds` (a folded id's
 * tickets too, A23): the ticket, how we know, its status and when it was created. Archived tickets stay on the archive,
 * as on a customer's Tickets tab. No search: a `ticketsSearch` left in the URL is ignored. Null while the person is
 * read.
 */
export function ProfileTicketsTab({
  profile: profileKey,
}: {
  profile: profileTicketsTab_profile$key | null | undefined;
}) {
  const profile = useFragment(profileTicketsTabFragment, profileKey);
  const name = profile?.displayName ?? 'the person';
  const { pager, prefix } = useTicketsTabParams();
  const list = useTicketsQuery({
    archived: false,
    search: '',
    requesterIds: profile ? [rawIdOfType('Profile', profile.id)] : [],
    enabled: !!profile,
    pager,
    prefix,
  });
  const columns = useRequesterViewColumns(list.dialogs);
  return (
    <div className="pt-[var(--spacing-system-m)]">
      {list.error ? (
        // Try Again reads the same page.
        <LoadFailed title="Couldn't load tickets." retry={() => void list.refetch()} />
      ) : (
        <TicketsTabTable
          list={list}
          columns={columns}
          gridKey="profile-raised-tickets"
          loading={!profile || list.isLoading}
          isFirstPage={pager.isFirstPage}
          subtitle={`Tickets where ${name} is the requester.`}
          empty={{
            icon: <TicketIcon />,
            title: 'No open tickets',
            description: `Open tickets raised by ${name} show here.`,
          }}
          itemName="result"
        />
      )}
    </div>
  );
}
