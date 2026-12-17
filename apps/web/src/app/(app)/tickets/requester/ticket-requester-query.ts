// The requester of a ticket (17tkuw64b10, spec A1–A38), from the ai-agent's `/chat/graphql`. Its own documents, not
// fields of GET_TICKET_QUERY or the list rows: the ai-agent serves these fields only where its client identity flag is
// on, and it refuses a whole document that names a field it lacks. Sent only while `useClientIdentityGate` is on.
//
// No variable here is named `profileId`: the gateway answers 502 to a request whose variables hold that key.

/** How OpenFrame knows who raised the ticket (`RequesterSource`). Signed in to Fae comes with Phase 2. */
export type RequesterSource = 'TECHNICIAN_PICK' | 'EMAIL_SENDER';

export type RequesterPhoneType = 'MOBILE' | 'WORK' | 'HOME' | 'OTHER';

/**
 * The person who raised the ticket, as they are now (A17, A19: a folded id reads as the kept person). `profileId` is
 * null once the contact was removed (A20): then only the stored name and phone are left.
 */
export interface TicketRequesterPerson {
  profileId: string | null;
  displayName: string | null;
  jobTitle: string | null;
  email: string | null;
  phones: Array<{ number: string; type: RequesterPhoneType | null }>;
}

/** A ticket's requester fields; both null when the ticket has none. */
export interface TicketRequester {
  requesterSource: RequesterSource | null;
  requesterPerson: TicketRequesterPerson | null;
}

/** The answer of {@link GET_TICKET_REQUESTER_QUERY}. */
export interface TicketRequesterTicket extends TicketRequester {
  id: string;
  ticketId: string;
  organizationId: string | null;
}

/** The ticket page's Requester section. */
export const GET_TICKET_REQUESTER_QUERY = `
  query GetTicketRequester($id: ID!) {
    ticket(id: $id) {
      id
      ticketId
      organizationId
      requesterSource
      requesterPerson {
        profileId
        displayName
        jobTitle
        email
        phones {
          number
          type
        }
      }
    }
  }
`;

/** A row's requester: the name and how we know, for the page of tickets a list shows. */
export interface TicketRowRequester {
  ticketId: string;
  requesterSource: RequesterSource | null;
  requesterPerson: Pick<TicketRequesterPerson, 'profileId' | 'displayName'> | null;
}

/**
 * The requesters of one page of a ticket list, by the tickets' global ids (`nodes`, one slot per id). A second read
 * beside the page rather than a field of its rows: where the backend lacks the fields only this read fails, and the
 * list still shows.
 */
export const GET_TICKET_ROW_REQUESTERS_QUERY = `
  query GetTicketRowRequesters($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on Ticket {
        ticketId
        requesterSource
        requesterPerson {
          profileId
          displayName
        }
      }
    }
  }
`;

/** One of the person's other tickets, in the Requester section's Also open row. */
export interface RequesterOpenTicket {
  ticketId: string;
  ticketNumber: number | null;
  title: string | null;
}

/** The person's open tickets (`TicketFilterInput.requesterIds`, A23), newest board position first. */
export const GET_REQUESTER_OPEN_TICKETS_QUERY = `
  query GetRequesterOpenTickets($personIds: [ID!]!, $statusIds: [ID!], $first: Int!, $sort: SortInput!) {
    tickets(filter: { requesterIds: $personIds, statusIds: $statusIds }, first: $first, sort: $sort) {
      edges {
        node {
          ticketId
          ticketNumber
          title
        }
      }
      filteredCount
    }
  }
`;

/** A requester refusal (A8), on `userErrors[].code`. */
export interface RequesterUserError {
  code?: string | null;
  field?: string[] | null;
  message: string;
}

/** Sets or changes the requester (A5): the person goes in with `TECHNICIAN_PICK`. */
export const SET_TICKET_REQUESTER_MUTATION = `
  mutation SetTicketRequester($input: UpdateTicketInput!) {
    updateTicket(input: $input) {
      ticket {
        id
      }
      userErrors {
        code
        field
        message
      }
    }
  }
`;

/** Clears the requester (A11); nothing happens on a ticket with none. */
export const UNLINK_TICKET_REQUESTER_MUTATION = `
  mutation UnlinkTicketRequester($input: TicketIdInput!) {
    unlinkRequesterFromTicket(input: $input) {
      ticket {
        id
      }
      userErrors {
        code
        field
        message
      }
    }
  }
`;
