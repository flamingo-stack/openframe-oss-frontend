'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { useClientIdentityGate } from '../../cloud-tenant-management/components/shared/use-tenant-management-gate';
import { API_ENDPOINTS } from '../constants';
import { CREATE_TICKET_MUTATION } from '../queries/ticket-queries';
import { isRequesterRefusal } from '../requester/requester-presentation';
import { RequesterRefusedError } from '../requester/use-ticket-requester';
import type { CreateTicketInput, Ticket, TicketPayload } from '../types/ticket.types';
import type { GraphQlResponse } from '../utils/graphql';
import { extractGraphQlData } from '../utils/graphql';
import { dialogsQueryKeys, ticketsQueryKeys } from '../utils/query-keys';

/** Only `CreateTicket` selects `ticketId`; the other `TicketPayload` mutations do not. */
type CreateTicketPayload = Omit<TicketPayload, 'ticket'> & { ticket: (Ticket & { ticketId: string }) | null };

async function createTicketApi(input: CreateTicketInput) {
  const response = await apiClient.post<GraphQlResponse<{ createTicket: CreateTicketPayload }>>(API_ENDPOINTS.GRAPHQL, {
    query: CREATE_TICKET_MUTATION,
    variables: { input },
  });

  const data = extractGraphQlData(response);
  const payload = data.createTicket;

  if (payload.userErrors?.length) {
    const [error] = payload.userErrors;
    // A requester refusal (A8) keeps its code: the form says it at the Requester field.
    throw isRequesterRefusal(error) ? new RequesterRefusedError(error) : new Error(error.message);
  }

  return payload.ticket;
}

/**
 * Creates the ticket and reports it; navigation is the form's job
 * (`useCreateTicketForm`), which still has assignments to apply afterwards.
 */
export function useCreateTicket() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  // Client identity (17tkuw6e7w3): `requesterId` is left out only once the gate answered off, where the ai-agent's
  // schema has no such input field and would refuse the whole create. An unanswered gate keeps it: a requester set
  // before the flags land (New Ticket for this person) came from a screen the gate had already shown.
  const requesterOff = useClientIdentityGate() === 'off';

  return useMutation({
    mutationFn: ({ requesterId, ...input }: CreateTicketInput) =>
      createTicketApi(!requesterOff && requesterId ? { ...input, requesterId } : input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ticketsQueryKeys.all });
      queryClient.invalidateQueries({ queryKey: dialogsQueryKeys.all });
      toast({ title: 'Success', description: 'Ticket created successfully', variant: 'success' });
    },
    onError: err => {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to create ticket',
        variant: 'destructive',
      });
    },
  });
}
