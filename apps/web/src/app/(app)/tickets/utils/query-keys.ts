import type { QueryClient } from '@tanstack/react-query';
import type { TicketListSort } from '../services/ticket-service.types';
import type { TicketType } from '../types/dialog.types';

/**
 * Query keys for tickets/dialogs React Query hooks
 */

export interface DialogsQueryParams {
  archived: boolean;
  search?: string;
  statusFilters?: string[];
  statusIds?: string[];
  organizationIds?: string[];
  /** Machine ids — the device detail tab's scope. */
  deviceIds?: string[];
  /** Raw profile ids — the user page's Tickets tab scope (client identity). */
  requesterIds?: string[];
  assigneeIds?: string[];
  tagIds?: string[];
  /** Only tickets with unread client-chat messages (the row badge). */
  unreadOnly?: boolean;
  /** Ticket types (`TicketFilterInput.types`); empty sends no filter. */
  types?: TicketType[];
  /** The rows carry `type`: a page cached without it must not answer a list that reads it. */
  withType?: boolean;
  /** User-chosen list sort; part of the key, as the cursor carries the sort it was issued for. */
  sort?: TicketListSort | null;
  /** Page size override (default 20). Part of the query key — lists fetched
   *  with different page sizes must not share a cache entry. */
  pageSize?: number;
}

export const dialogsQueryKeys = {
  // Base key for all dialogs queries
  all: ['dialogs'] as const,

  // All list queries (one page each: a `TicketsPage`)
  lists: () => [...dialogsQueryKeys.all, 'list'] as const,

  // A list with its parameters, without the page: `useQueryPage` appends the page's variables (one query per page)
  list: (params: DialogsQueryParams) =>
    [
      ...dialogsQueryKeys.lists(),
      {
        archived: params.archived,
        search: params.search || '',
        statusFilters: params.statusFilters || [],
        statusIds: params.statusIds || [],
        organizationIds: params.organizationIds || [],
        deviceIds: params.deviceIds || [],
        requesterIds: params.requesterIds || [],
        assigneeIds: params.assigneeIds || [],
        tagIds: params.tagIds || [],
        unreadOnly: params.unreadOnly ?? false,
        types: params.types || [],
        withType: params.withType ?? false,
        sort: params.sort ? `${params.sort.field}:${params.sort.direction}` : '',
        pageSize: params.pageSize ?? 20,
      },
    ] as const,

  // All board column queries (one infinite query per status), keyed by statusId.
  boardColumns: () => [...dialogsQueryKeys.all, 'boardColumn'] as const,

  // Specific board column keyed by statusId + search + filters
  boardColumn: (
    statusId: string,
    params: {
      search?: string;
      organizationIds?: string[];
      assigneeIds?: string[];
      tagIds?: string[];
      unreadOnly?: boolean;
      activity?: string[];
    },
  ) =>
    [
      ...dialogsQueryKeys.boardColumns(),
      statusId,
      {
        search: params.search || '',
        organizationIds: params.organizationIds || [],
        assigneeIds: params.assigneeIds || [],
        tagIds: params.tagIds || [],
        unreadOnly: params.unreadOnly ?? false,
        activity: params.activity || [],
      },
    ] as const,
} as const;

/**
 * Utility to invalidate all dialogs queries
 */
export const invalidateAllDialogs = (queryClient: QueryClient) => {
  return queryClient.invalidateQueries({ queryKey: dialogsQueryKeys.all });
};

/**
 * Query keys for tickets React Query hooks
 */
export const ticketsQueryKeys = {
  all: ['tickets'] as const,
  tags: () => [...ticketsQueryKeys.all, 'tags'] as const,
  detail: (id: string) => [...ticketsQueryKeys.all, 'detail', id] as const,
  /** The ticket's email side (email-to-ticket): under its detail key, refreshed with it. */
  email: (id: string) => [...ticketsQueryKeys.detail(id), 'email'] as const,
  /** The ticket's requester (client identity): under its detail key, refreshed with it. */
  requester: (id: string) => [...ticketsQueryKeys.detail(id), 'requester'] as const,
  /** The requesters of a page of rows, by the page's ticket ids. */
  rowRequesters: (ticketIds: readonly string[]) => [...ticketsQueryKeys.all, 'row-requesters', ticketIds] as const,
  /** A person's open tickets (the Requester section's Also open). */
  requesterOpenTickets: (personId: string) => [...ticketsQueryKeys.all, 'requester-open', personId] as const,
  /** Where each of the ticket's files came from (chat attachments): under its detail key, refreshed with it. */
  attachmentSources: (id: string) => [...ticketsQueryKeys.detail(id), 'attachment-sources'] as const,
  /** The ticket's counterpart in the PSA: under its detail key, refreshed with it. */
  externalRef: (id: string) => [...ticketsQueryKeys.detail(id), 'external-ref'] as const,
  // Edit-form ticket fetch. Distinct from `detail` (which caches a Dialog) so the
  // full Ticket shape (statusDefinition, availableTransitions) isn't clobbered by — or read from — the Dialog cache.
  editForm: (id: string) => [...ticketsQueryKeys.all, 'editForm', id] as const,
  statistics: () => [...ticketsQueryKeys.all, 'statistics'] as const,
  /** The number one opening of the "Archive Resolved" dialog states, under the archive's filter. */
  resolvedCount: (resolvedStatusId: string | undefined, filter: object, opening: number) =>
    [...ticketsQueryKeys.all, 'resolved-count', resolvedStatusId, filter, opening] as const,
  statusTransitions: () => [...ticketsQueryKeys.all, 'statusTransitions'] as const,
  statusTransitionRules: () => [...ticketsQueryKeys.all, 'statusTransitionRules'] as const,
  statuses: () => [...ticketsQueryKeys.all, 'statuses'] as const,
} as const;
