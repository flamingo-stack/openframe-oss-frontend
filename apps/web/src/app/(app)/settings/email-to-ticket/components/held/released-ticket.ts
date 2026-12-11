import { fetchQuery, graphql } from 'react-relay';
import type { releasedTicketQuery as ReleasedTicketQueryType } from '@/__generated__/releasedTicketQuery.graphql';
import { formatTicketRef } from '@/app/(app)/tickets/utils/ticket-ref';
import { getRelayEnvironment } from '@/lib/relay';

// The release (ai-agent, `/chat/graphql`) answers with the held email's id alone. What it did with the email, a new
// ticket or a message on the ticket of its thread, is the api's resolution of that row: read once, right after.
export const releasedTicketQuery = graphql`
  query releasedTicketQuery($id: ID!) {
    node(id: $id) {
      ... on HeldEmail {
        id
        resolution {
          appendedToExisting
          ticket {
            ticketNumber
            title
          }
        }
      }
    }
  }
`;

/** Where a released email went: its ticket, and whether that ticket was there before (the email's thread had one). */
export interface ReleasedTicket {
  ref: string;
  appended: boolean;
}

/** The released email's ticket, or null when the read fails or names no ticket: the toast then says less, not wrong. */
export async function readReleasedTicket(heldEmailId: string): Promise<ReleasedTicket | null> {
  try {
    const data = await fetchQuery<ReleasedTicketQueryType>(
      getRelayEnvironment(),
      releasedTicketQuery,
      { id: heldEmailId },
      { fetchPolicy: 'network-only' },
    ).toPromise();
    const resolution = data?.node?.resolution;
    const ticket = resolution?.ticket;
    if (!resolution || !ticket) return null;
    return {
      ref: formatTicketRef(ticket, 'the ticket'),
      appended: resolution.appendedToExisting,
    };
  } catch {
    return null;
  }
}

/** The success toast of Create Ticket: what happened to the email, in the words of where it is now. */
export function releasedToast(ticket: ReleasedTicket | null): { title: string; description: string } {
  if (!ticket) return { title: 'Email released', description: 'It is on a ticket now. Find it in Tickets.' };
  if (ticket.appended) {
    return {
      title: 'Added to an existing ticket',
      description: `The email belongs to the thread of ticket ${ticket.ref}, so it joined that ticket as a message.`,
    };
  }
  return { title: 'Ticket created', description: `The email is now ticket ${ticket.ref}.` };
}
