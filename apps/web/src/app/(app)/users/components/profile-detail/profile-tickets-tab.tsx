'use client';

import { useRouter } from 'next/navigation';
import { graphql, useFragment } from 'react-relay';
import type { profileTicketsTab_profile$key } from '@/__generated__/profileTicketsTab_profile.graphql';
import { rawIdOfType } from '@/lib/relay-id';
import { routes, type TicketPrefill } from '@/lib/routes';
import { TicketsTabTable } from '../../../tickets/components/tickets-tab-table';

const profileTicketsTabFragment = graphql`
  fragment profileTicketsTab_profile on Profile {
    id
    displayName
    customers {
      organizationId
      name
    }
  }
`;

/**
 * What New Ticket for this person starts with: the person, and their customer when they are at exactly one (the ticket
 * takes its customer from its device otherwise).
 */
export function newTicketPrefill(person: {
  id: string;
  displayName: string;
  customers: ReadonlyArray<{ organizationId: string; name: string }>;
}): TicketPrefill {
  const [only] = person.customers.length === 1 ? person.customers : [];
  return {
    requesterId: rawIdOfType('Profile', person.id),
    requesterName: person.displayName,
    organizationId: only?.organizationId,
    organizationName: only?.name,
  };
}

/**
 * The person's tickets (17tkuw6e7w3, F32; prototype tab 2, Tickets): every open ticket they raised, by
 * `TicketFilterInput.requesterIds` (a folded id's tickets too, A23), with New Ticket for this person. Archived tickets
 * stay on the archive, as on a customer's Tickets tab.
 */
export function ProfileTicketsTab({ profile: profileKey }: { profile: profileTicketsTab_profile$key }) {
  const profile = useFragment(profileTicketsTabFragment, profileKey);
  const router = useRouter();

  return (
    <TicketsTabTable
      scope={{ requesterIds: [rawIdOfType('Profile', profile.id)] }}
      gridKey="profile-tickets"
      emptyText={`${profile.displayName} has raised no open tickets.`}
      newTicket={{
        label: `New Ticket for ${profile.displayName}`,
        onClick: () => router.push(routes.tickets.new(newTicketPrefill(profile))),
      }}
    />
  );
}
