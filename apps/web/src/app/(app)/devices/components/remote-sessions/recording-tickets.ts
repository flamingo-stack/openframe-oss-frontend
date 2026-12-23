import { graphql } from 'react-relay';
import { readInlineData } from 'relay-runtime';
import type { recordingTickets_ticket$key as RecordingTicketRef } from '@/__generated__/recordingTickets_ticket.graphql';
import { getFullImageUrl } from '@/lib/image-url';

// The Assigned Tickets table of the recording page: the tickets linked to the
// session, as the table reads them.

/** A linked ticket as the table reads it, spread in the read and in both mutation payloads. */
const recordingTicketFragment = graphql`
  fragment recordingTickets_ticket on RemoteSessionTicketLink @inline {
    ticketId
    ticketNumber
    title
    statusName
    statusKind
    statusColor
    assignedName
    assignedAvatarUrl
    createdAt
  }
`;

/** One row of the Assigned Tickets table. */
export interface RecordingTicket {
  /** The raw ticket id: what the ticket page opens on and what assign / unassign send. */
  id: string;
  ticketNumber: number | null;
  title: string;
  statusName: string | null;
  statusKind: string | null;
  statusColor: string | null;
  /** Null when nobody is assigned. */
  assignedName: string | null;
  /** The assignee's photo; null without one (the row shows initials). */
  assignedAvatarUrl: string | null;
  /** When the ticket was created (ISO), for "3891 • 5 min ago"; null when the ticket is gone. */
  createdAt: string | null;
}

export function toRecordingTicket(ref: RecordingTicketRef): RecordingTicket {
  const ticket = readInlineData(recordingTicketFragment, ref);
  return {
    id: ticket.ticketId,
    ticketNumber: ticket.ticketNumber ?? null,
    title: ticket.title || 'Untitled Ticket',
    statusName: ticket.statusName ?? null,
    statusKind: ticket.statusKind ?? null,
    statusColor: ticket.statusColor ?? null,
    assignedName: ticket.assignedName ?? null,
    assignedAvatarUrl: getFullImageUrl(ticket.assignedAvatarUrl) ?? null,
    createdAt: ticket.createdAt != null ? String(ticket.createdAt) : null,
  };
}

/** The "Search for Tickets" box: a title or a ticket number containing the text. */
export function matchesTicketSearch(ticket: RecordingTicket, search: string): boolean {
  const query = search.trim().toLowerCase();
  if (!query) return true;
  return (
    ticket.title.toLowerCase().includes(query) ||
    (ticket.ticketNumber != null && String(ticket.ticketNumber).includes(query.replace(/^#/, '')))
  );
}

/** An assignee's initials, for a missing picture. */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('');
}

/** The distinct values of a column, as its funnel's options. */
export function filterOptions(values: string[]) {
  return [...new Set(values)].sort().map(value => ({ id: value, value, label: value }));
}
