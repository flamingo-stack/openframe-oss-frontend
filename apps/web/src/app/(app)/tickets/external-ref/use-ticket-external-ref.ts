'use client';

import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { API_ENDPOINTS } from '../constants';
import { extractGraphQlData, type GraphQlResponse } from '../utils/graphql';
import { ticketsQueryKeys } from '../utils/query-keys';
import { GET_TICKET_EXTERNAL_REF_QUERY, type TicketExternalRef } from './ticket-external-ref-query';

/**
 * A ticket's PSA reference; null while it is read, when there is none, and when the read fails (an older backend). The
 * PSA writes it after the ticket is escalated, so it is asked for again when the technician comes back to the tab.
 */
export function useTicketExternalRef(ticketId: string): TicketExternalRef | null {
  const { data } = useQuery<TicketExternalRef | null>({
    queryKey: ticketsQueryKeys.externalRef(ticketId),
    enabled: !!ticketId,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: false,
    queryFn: async () => {
      const response = await apiClient.post<
        GraphQlResponse<{ ticket: { externalRef: TicketExternalRef | null } | null }>
      >(API_ENDPOINTS.GRAPHQL, { query: GET_TICKET_EXTERNAL_REF_QUERY, variables: { id: ticketId } });
      return extractGraphQlData(response).ticket?.externalRef ?? null;
    },
  });
  return data ?? null;
}
