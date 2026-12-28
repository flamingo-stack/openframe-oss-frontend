'use client';

import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { ensureGlobalIdForType } from '@/lib/relay-id';
import { API_ENDPOINTS } from '../constants';
import { TICKETS_DEFAULT_SORT } from '../queries/ticket-queries';
import { useTicketStatusesQuery } from '../statuses/hooks/use-ticket-statuses-query';
import { extractGraphQlData, type GraphQlResponse } from '../utils/graphql';
import { ticketsQueryKeys } from '../utils/query-keys';
import { TICKET_STATUS_KIND } from '../utils/ticket-statistics';
import { isRequesterRefusal, requesterRefusalMessage } from './requester-presentation';
import {
  GET_REQUESTER_OPEN_TICKETS_QUERY,
  GET_TICKET_REQUESTER_QUERY,
  GET_TICKET_ROW_REQUESTERS_QUERY,
  type RequesterOpenTicket,
  type RequesterUserError,
  type TicketRequesterTicket,
  type TicketRowRequester,
} from './ticket-requester-query';

/**
 * A ticket's requester, for its page and its edit form. `enabled` only while the client identity gate is on; `staleTime`
 * is 0 on the edit form, which reads the ticket itself again each time it opens.
 */
export function useTicketRequester(
  ticketId: string,
  { enabled, staleTime = 30_000 }: { enabled: boolean; staleTime?: number },
) {
  return useQuery<TicketRequesterTicket | null>({
    queryKey: ticketsQueryKeys.requester(ticketId),
    enabled: enabled && !!ticketId,
    staleTime,
    queryFn: async () => {
      const response = await apiClient.post<GraphQlResponse<{ ticket: TicketRequesterTicket | null }>>(
        API_ENDPOINTS.GRAPHQL,
        { query: GET_TICKET_REQUESTER_QUERY, variables: { id: ticketId } },
      );
      return extractGraphQlData(response).ticket;
    },
  });
}

/** How many of the person's open tickets are asked for: the section shows five besides this one. */
const OPEN_TICKETS_ASKED = 6;

/**
 * The person's open tickets: every status but Resolved and Archived. Waits for the status ids, as the lists do: an
 * empty status filter would count closed tickets. `isLoading` holds through both reads, and ends without `data` when
 * either fails.
 */
export function useRequesterOpenTickets(personId: string | null, { enabled }: { enabled: boolean }) {
  const statuses = useTicketStatusesQuery({ enabled: enabled && !!personId });
  const openStatusIds = (statuses.data?.snapshot ?? [])
    .filter(status => status.kind !== TICKET_STATUS_KIND.RESOLVED && status.kind !== TICKET_STATUS_KIND.ARCHIVED)
    .map(status => status.id);
  const query = useQuery<{ tickets: RequesterOpenTicket[]; filteredCount: number }>({
    queryKey: [...ticketsQueryKeys.requesterOpenTickets(personId ?? ''), openStatusIds],
    enabled: enabled && !!personId && openStatusIds.length > 0,
    staleTime: 30_000,
    queryFn: async () => {
      const response = await apiClient.post<
        GraphQlResponse<{
          tickets: { edges: Array<{ node: RequesterOpenTicket }>; filteredCount: number };
        }>
      >(API_ENDPOINTS.GRAPHQL, {
        query: GET_REQUESTER_OPEN_TICKETS_QUERY,
        variables: {
          personIds: [personId],
          statusIds: openStatusIds,
          first: OPEN_TICKETS_ASKED,
          sort: TICKETS_DEFAULT_SORT,
        },
      });
      const { tickets } = extractGraphQlData(response);
      return { tickets: tickets.edges.map(edge => edge.node), filteredCount: tickets.filteredCount };
    },
  });
  return { data: query.data, isLoading: statuses.isLoading || query.isLoading };
}

const NO_ROW_REQUESTERS = new Map<string, TicketRowRequester>();

/**
 * The requesters of the rows a list shows, by raw ticket id: one read per page. `enabled` only while the client identity
 * gate is on. A failed read (a backend without the fields) leaves the column empty and the list as it is.
 */
export function useTicketRowRequesters(ticketIds: string[], { enabled }: { enabled: boolean }) {
  const ids = [...new Set(ticketIds.filter(Boolean))].sort();
  const query = useQuery<Map<string, TicketRowRequester>>({
    queryKey: ticketsQueryKeys.rowRequesters(ids),
    enabled: enabled && ids.length > 0,
    staleTime: 30_000,
    placeholderData: previous => previous,
    queryFn: async () => {
      const response = await apiClient.post<GraphQlResponse<{ nodes: Array<TicketRowRequester | null> }>>(
        API_ENDPOINTS.GRAPHQL,
        {
          query: GET_TICKET_ROW_REQUESTERS_QUERY,
          variables: { ids: ids.map(id => ensureGlobalIdForType('Ticket', id)) },
        },
      );
      const nodes = extractGraphQlData(response).nodes;
      return new Map(nodes.flatMap(node => (node?.ticketId ? [[node.ticketId, node] as const] : [])));
    },
  });
  return {
    requesters: enabled ? (query.data ?? NO_ROW_REQUESTERS) : NO_ROW_REQUESTERS,
    /**
     * The page's requesters are still read: the cells draw their bars. The previous page's answer, kept while the new
     * one is read, does not count: read against the new rows it would say "Requester unknown" for each of them.
     */
    isLoading: enabled && ids.length > 0 && (query.isLoading || query.isPlaceholderData),
  };
}

/** A write refused because of its requester (A8), in the words the Requester field shows. */
export class RequesterRefusedError extends Error {
  constructor(error: RequesterUserError) {
    super(requesterRefusalMessage(error));
    this.name = 'RequesterRefusedError';
  }
}

/** What a ticket write throws for its user error: the form says a requester refusal (A8) at the Requester field. */
export function ticketWriteError(error: RequesterUserError): Error {
  return isRequesterRefusal(error) ? new RequesterRefusedError(error) : new Error(error.message);
}
