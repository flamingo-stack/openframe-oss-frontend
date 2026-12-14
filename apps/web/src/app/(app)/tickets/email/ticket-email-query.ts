// A ticket's email side (email-to-ticket, contract part C), from the ai-agent's `/chat/graphql`. Its own document, not
// fields of GET_TICKET_QUERY: the types exist only where the backend runs email-to-ticket, and the ai-agent refuses a
// whole document that names a field it lacks. Asked for only while the `email-to-ticket` flag is on.

/** Where the ticket came from, who wrote it, and which replies can reach them now. */
export const GET_TICKET_EMAIL_QUERY = `
  query GetTicketEmail($id: ID!) {
    ticket(id: $id) {
      id
      emailOrigin {
        mailboxAddress
        senderAddress
        cc
      }
      requester {
        name
        email
        matchedAddress
        linkedDevices {
          machineId
        }
      }
      emailReply {
        available
        unavailableReason
        cc
        toOptions {
          address
          suggested
        }
        mailboxes {
          suggested
          mailbox {
            id
          }
        }
      }
      chatReplyAvailable
    }
  }
`;

export type TicketEmailReplyUnavailableReason = 'NO_MAILBOX' | 'MAILBOX_CANNOT_SEND' | 'NO_RECIPIENT' | 'TICKET_CLOSED';

/**
 * How a reply by email would leave (contract part C, rules behind `emailReply`): the people it may go to when the
 * ticket's device is linked to several (`toOptions`, D33; else the server's own recipient, which the send leaves to
 * it), who gets a copy (`cc`, read-only) and the mailboxes it may leave through, one of them suggested. Only the
 * mailbox's id is asked for: the ai-agent knows nothing else of it without the router.
 */
export interface TicketEmailReply {
  available: boolean;
  unavailableReason: TicketEmailReplyUnavailableReason | null;
  cc: string[];
  toOptions: Array<{ address: string; suggested: boolean }>;
  mailboxes: Array<{ suggested: boolean; mailbox: { id: string } }>;
}

/** The answer of {@link GET_TICKET_EMAIL_QUERY}. */
export interface TicketEmail {
  id: string;
  /** Null on a ticket not created from email. */
  emailOrigin: { mailboxAddress: string; senderAddress: string; cc: string[] } | null;
  /** The directory user the sender was matched to; null when there is none. */
  requester: {
    name: string | null;
    email: string | null;
    /** The address the person is answered at. */
    matchedAddress: string;
    linkedDevices: Array<{ machineId: string }>;
  } | null;
  /** Null for a caller that is not a technician. */
  emailReply: TicketEmailReply | null;
  chatReplyAvailable: boolean;
}
