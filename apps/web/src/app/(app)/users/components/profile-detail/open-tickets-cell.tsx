'use client';

import { InfoCell } from '@/app/components/shared/info-cell';
import { rawIdOfType } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import { useRequesterOpenTickets } from '../../../tickets/requester/use-ticket-requester';
import { LinkValue } from './link-value';

/** The number the ticket page shows for the same person: neither Resolved nor Archived. Unread, the empty mark. */
export function OpenTicketsCell({ personId, enabled }: { personId: string; enabled: boolean }) {
  const { data, isLoading } = useRequesterOpenTickets(rawIdOfType('Profile', personId), { enabled });
  const count = data?.filteredCount;
  return (
    <InfoCell
      label="Open Tickets"
      loading={!enabled || isLoading}
      skeletonWidth="w-6"
      value={
        count === undefined ? null : (
          <LinkValue href={routes.users.details(personId, { tab: 'tickets' })}>{String(count)}</LinkValue>
        )
      }
    />
  );
}
