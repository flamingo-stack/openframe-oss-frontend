'use client';

import { TagIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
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
    notAPerson
    deprovisionedSince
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
 * stay on the archive, as on a customer's Tickets tab, so with none left the tab says "no open tickets" (Figma 11.5's
 * "hasn't raised a ticket yet" would be wrong for them).
 */
export function ProfileTicketsTab({ profile: profileKey }: { profile: profileTicketsTab_profile$key }) {
  const profile = useFragment(profileTicketsTabFragment, profileKey);
  const router = useRouter();
  // The backend refuses them as a requester (TICKET_REQUESTER_NOT_ELIGIBLE).
  const canBeRequester = !profile.notAPerson && !profile.deprovisionedSince;

  return (
    // The gap under the tab bar the page's other tabs have (UserTabHeading).
    <div className="pt-[var(--spacing-system-xl)] content-md:pt-[var(--spacing-system-l)]">
      <TicketsTabTable
        scope={{ requesterIds: [rawIdOfType('Profile', profile.id)] }}
        gridKey="profile-tickets"
        subtitle={`Tickets where ${profile.displayName} is the requester.`}
        empty={{
          icon: <TagIcon />,
          title: 'No tickets',
          description: `${profile.displayName} has no open tickets.`,
        }}
        newTicket={
          canBeRequester
            ? {
                label: `New Ticket for ${profile.displayName}`,
                onClick: () => router.push(routes.tickets.new(newTicketPrefill(profile))),
              }
            : undefined
        }
      />
    </div>
  );
}
