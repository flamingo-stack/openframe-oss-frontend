'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { ensureGlobalIdForType } from '@/lib/relay-id';
import { API_ENDPOINTS } from '../constants';
import { TICKETS_DEFAULT_SORT } from '../queries/ticket-queries';
import { useTicketStatusesQuery } from '../statuses/hooks/use-ticket-statuses-query';
import { extractGraphQlData, type GraphQlResponse } from '../utils/graphql';
import { dialogsQueryKeys, ticketsQueryKeys } from '../utils/query-keys';
import { TICKET_STATUS_KIND } from '../utils/ticket-statistics';
import { requesterRefusalMessage } from './requester-presentation';
import {
  GET_REQUESTER_OPEN_TICKETS_QUERY,
  GET_TICKET_REQUESTER_QUERY,
  GET_TICKET_ROW_REQUESTERS_QUERY,
  type RequesterOpenTicket,
  type RequesterUserError,
  SET_TICKET_REQUESTER_MUTATION,
  type TicketRequesterTicket,
  type TicketRowRequester,
  UNLINK_TICKET_REQUESTER_MUTATION,
} from './ticket-requester-query';

/** The ticket page's requester. `enabled` only while the client identity gate is on. */
export function useTicketRequester(ticketId: string, { enabled }: { enabled: boolean }) {
  return useQuery<TicketRequesterTicket | null>({
    queryKey: ticketsQueryKeys.requester(ticketId),
    enabled: enabled && !!ticketId,
    staleTime: 30_000,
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
 * empty status filter would count closed tickets.
 */
export function useRequesterOpenTickets(personId: string | null, { enabled }: { enabled: boolean }) {
  const statuses = useTicketStatusesQuery({ enabled: enabled && !!personId });
  const openStatusIds = (statuses.data?.snapshot ?? [])
    .filter(status => status.kind !== TICKET_STATUS_KIND.RESOLVED && status.kind !== TICKET_STATUS_KIND.ARCHIVED)
    .map(status => status.id);
  return useQuery<{ tickets: RequesterOpenTicket[]; filteredCount: number }>({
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

/** A requester refusal (A8) or any other user error of the write, with its code. */
export class RequesterRefusedError extends Error {
  readonly code: string | null;

  constructor(error: RequesterUserError) {
    super(requesterRefusalMessage(error));
    this.name = 'RequesterRefusedError';
    this.code = error.code ?? null;
  }
}

interface RequesterPayload {
  ticket: { id: string } | null;
  userErrors: RequesterUserError[];
}

async function sendRequesterWrite(field: string, query: string, input: object): Promise<void> {
  const response = await apiClient.post<GraphQlResponse<Record<string, RequesterPayload>>>(API_ENDPOINTS.GRAPHQL, {
    query,
    variables: { input },
  });
  const payload = extractGraphQlData(response)[field];
  if (payload?.userErrors?.length) throw new RequesterRefusedError(payload.userErrors[0]);
}

/**
 * Sets, changes or clears a ticket's requester: `requesterId` set = that person (`TECHNICIAN_PICK`, A5), null = clear
 * (`unlinkRequesterFromTicket`, A11). Neither changes the ticket's customer.
 */
export function useChangeTicketRequester(ticketId: string, { onDone }: { onDone?: () => void } = {}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (requesterId: string | null) =>
      requesterId
        ? sendRequesterWrite('updateTicket', SET_TICKET_REQUESTER_MUTATION, { id: ticketId, requesterId })
        : sendRequesterWrite('unlinkRequesterFromTicket', UNLINK_TICKET_REQUESTER_MUTATION, { id: ticketId }),
    onSuccess: (_result, requesterId) => {
      void queryClient.invalidateQueries({ queryKey: ticketsQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: dialogsQueryKeys.all });
      toast({
        title: 'Success',
        description: requesterId ? 'Requester changed' : 'Requester removed',
        variant: 'success',
      });
      onDone?.();
    },
    onError: error => {
      toast({
        title: "Couldn't change the requester",
        description: error instanceof Error ? error.message : 'Please try again.',
        variant: 'destructive',
      });
    },
  });
}
