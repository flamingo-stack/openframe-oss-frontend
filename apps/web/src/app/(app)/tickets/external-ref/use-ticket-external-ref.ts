'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import { apiClient } from '@/lib/api-client';
import { onAppResume } from '@/lib/native-shell';
import { sessionPollsAllowed } from '@/lib/session-poll';
import { API_ENDPOINTS } from '../constants';
import { extractGraphQlData, type GraphQlResponse } from '../utils/graphql';
import { ticketsQueryKeys } from '../utils/query-keys';
import { GET_TICKET_EXTERNAL_REF_QUERY, type TicketExternalRef } from './ticket-external-ref-query';

/**
 * A ticket's PSA reference; null while it is first read, when there is none, and when that read fails (an older
 * backend refuses the field). The PSA writes it after the ticket is escalated, often while the technician is looking at
 * the PSA, so it is read again on every return to the app. A reread that fails keeps the reference already read.
 */
export function useTicketExternalRef(ticketId: string): TicketExternalRef | null {
  const { data, refetch } = useQuery<TicketExternalRef | null>({
    queryKey: ticketsQueryKeys.externalRef(ticketId),
    enabled: !!ticketId,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const response = await apiClient.post<
        GraphQlResponse<{ ticket: { externalRef: TicketExternalRef | null } | null }>
      >(API_ENDPOINTS.GRAPHQL, { query: GET_TICKET_EXTERNAL_REF_QUERY, variables: { id: ticketId } });
      return extractGraphQlData(response).ticket?.externalRef ?? null;
    },
  });
  const subscriptionOpen = useSubscriptionOpen();
  const rereads = !!ticketId && subscriptionOpen;

  useEffect(() => {
    if (!rereads) return undefined;
    const reread = () => {
      if (document.visibilityState !== 'visible' || !sessionPollsAllowed()) return;
      // A tab switch is both events below: the second joins the read the first one started.
      void refetch({ cancelRefetch: false });
    };
    // The tab shown again; the window in front again (the PSA was in a window beside it, so this tab never hid); the
    // mobile app back in the foreground.
    document.addEventListener('visibilitychange', reread);
    window.addEventListener('focus', reread);
    const removeResume = onAppResume(reread, 'Ticket PSA reference');
    return () => {
      document.removeEventListener('visibilitychange', reread);
      window.removeEventListener('focus', reread);
      removeResume();
    };
  }, [rereads, refetch]);

  return data ?? null;
}
