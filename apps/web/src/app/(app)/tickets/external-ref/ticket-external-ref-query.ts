// A ticket's PSA reference, from the ai-agent's `/chat/graphql`. Its own document, not a field of GET_TICKET_QUERY: the
// ai-agent refuses a whole document that names a field it lacks, and the ticket page must open on an older backend.

/** A ticket's counterpart in the PSA, written by the PSA integration through the External API. */
export interface TicketExternalRef {
  /** The PSA, as the integration named it, in lower case. */
  system: string;
  externalId: string;
  /** Null when the integration stored only the number. */
  url: string | null;
}

export const GET_TICKET_EXTERNAL_REF_QUERY = `
  query GetTicketExternalRef($id: ID!) {
    ticket(id: $id) {
      id
      externalRef {
        system
        externalId
        url
      }
    }
  }
`;
