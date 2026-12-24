'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { API_ENDPOINTS } from '../constants';
import {
  ASSIGN_TICKET_MUTATION,
  UNASSIGN_TICKET_MUTATION,
  UNLINK_DEVICE_FROM_TICKET_MUTATION,
  UNLINK_ORGANIZATION_FROM_TICKET_MUTATION,
  UPDATE_TICKET_MUTATION,
} from '../queries/ticket-queries';
import { UNLINK_TICKET_REQUESTER_MUTATION } from '../requester/ticket-requester-query';
import { ticketWriteError } from '../requester/use-ticket-requester';
import type { Ticket, TicketPayload, UpdateTicketInput } from '../types/ticket.types';
import type { GraphQlResponse } from '../utils/graphql';
import { extractGraphQlData } from '../utils/graphql';
import { dialogsQueryKeys, ticketsQueryKeys } from '../utils/query-keys';

async function runTicketMutation<K extends string>(
  query: string,
  variables: Record<string, unknown>,
  key: K,
): Promise<Ticket | null> {
  const response = await apiClient.post<GraphQlResponse<Record<K, TicketPayload>>>(API_ENDPOINTS.GRAPHQL, {
    query,
    variables,
  });

  const data = extractGraphQlData(response);
  const payload = data[key];

  if (payload.userErrors?.length) {
    throw ticketWriteError(payload.userErrors[0]);
  }

  return payload.ticket;
}

/**
 * One Save of the edit form, several writes in a row: a later one that is refused leaves the earlier ones saved. A new
 * requester goes in the same write as a new customer (the backend moves the ticket first, then checks the person is
 * there); a cleared one goes last, so a refused update does not cost the ticket its requester.
 */
async function updateTicketApi(input: UpdateTicketInput): Promise<Ticket | null> {
  const { id, deviceId, organizationId, assigneeId, requesterId, ...rest } = input;
  let latest: Ticket | null = null;

  if (organizationId === null) {
    latest = await runTicketMutation(
      UNLINK_ORGANIZATION_FROM_TICKET_MUTATION,
      { input: { id } },
      'unlinkOrganizationFromTicket',
    );
  }

  if (deviceId === null) {
    latest = await runTicketMutation(UNLINK_DEVICE_FROM_TICKET_MUTATION, { input: { id } }, 'unlinkDeviceFromTicket');
  }

  if (assigneeId === null) {
    latest = await runTicketMutation(UNASSIGN_TICKET_MUTATION, { input: { id } }, 'unassignTicket');
  } else if (typeof assigneeId === 'string') {
    latest = await runTicketMutation(ASSIGN_TICKET_MUTATION, { input: { id, assigneeId } }, 'assignTicket');
  }

  const updateInput: UpdateTicketInput = { id, ...rest };
  if (typeof deviceId === 'string') updateInput.deviceId = deviceId;
  if (typeof organizationId === 'string') updateInput.organizationId = organizationId;
  if (typeof requesterId === 'string') updateInput.requesterId = requesterId;

  const hasFieldsToUpdate = Object.keys(updateInput).some(
    k => k !== 'id' && updateInput[k as keyof UpdateTicketInput] !== undefined,
  );

  if (hasFieldsToUpdate) {
    latest = await runTicketMutation(UPDATE_TICKET_MUTATION, { input: updateInput }, 'updateTicket');
  }

  if (requesterId === null) {
    await runTicketMutation(UNLINK_TICKET_REQUESTER_MUTATION, { input: { id } }, 'unlinkRequesterFromTicket');
  }

  return latest;
}

/**
 * Writes the ticket and reports it; navigation is the form's job
 * (`useCreateTicketForm`), which still has assignments to apply afterwards.
 */
export function useUpdateTicket() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateTicketApi,
    // After a refusal too: the writes before the refused one are saved.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ticketsQueryKeys.all });
      queryClient.invalidateQueries({ queryKey: dialogsQueryKeys.all });
    },
    onSuccess: () => {
      toast({ title: 'Success', description: 'Ticket updated successfully', variant: 'success' });
    },
    onError: err => {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to update ticket',
        variant: 'destructive',
      });
    },
  });
}
