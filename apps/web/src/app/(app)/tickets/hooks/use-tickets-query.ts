'use client';

import { type UseCursorPagerReturn, useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useIsFetching } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { useQueryPage } from '@/app/hooks/use-query-page';
import { ticketService } from '../services';
import type { TicketsPage } from '../services/ticket-service.types';
import { useTicketStatusesQuery } from '../statuses/hooks/use-ticket-statuses-query';
import type { Dialog } from '../types/dialog.types';
import { type DialogsQueryParams, dialogsQueryKeys } from '../utils/query-keys';

/** One page of a ticket list; a ticket table's loading state draws this many rows. */
export const TICKETS_PAGE_SIZE = 20;

const NO_TICKETS: Dialog[] = [];

interface UseTicketsQueryOptions extends Omit<DialogsQueryParams, 'statusIds' | 'pageSize'> {
  /**
   * The list's page in the URL (`useCursorPager` over `PAGED_LISTS.tickets`, `TICKETS_PAGE_SIZE`): which page is read,
   * and the drop of a cursor the server refused or answered empty.
   */
  pager: UseCursorPagerReturn;
  /** The list's URL prefix (a detail page's tab): its auto-refresh interval sits beside its other params. */
  prefix?: string;
  /**
   * `false` holds the request — a scoped list must not fall back to the whole tenant while its scope id is unknown.
   * A held list keeps its cursor: the page in the URL is read once the scope is known.
   */
  enabled?: boolean;
}

/**
 * A page of a ticket list (the /tickets table, its archive, a device's and a customer's Tickets tab), read through
 * `/chat/graphql` one page per cursor (`useQueryPage`): the page the URL's pager names, the previous page kept on
 * screen while the next is read, a refused or emptied cursor dropped to page 1, and the auto-refresh timer. The board
 * keeps its own infinite columns (`use-tickets-board-query.ts`).
 */
export function useTicketsQuery({
  archived,
  search,
  statusFilters,
  organizationIds,
  deviceIds,
  requesterIds,
  assigneeIds,
  tagIds,
  unreadOnly,
  types,
  withType,
  sort,
  pager,
  prefix,
  enabled = true,
}: UseTicketsQueryOptions) {
  const { toast } = useToast();

  const statusesQuery = useTicketStatusesQuery({ enabled: true });
  // The table filters by status id (selected ids, the archived id, or all
  // non-archived ids when nothing is selected).
  const statusIds = useMemo(() => {
    const snapshot = statusesQuery.data?.snapshot;
    if (archived) {
      const archivedId = snapshot?.find(s => s.kind === 'ARCHIVED')?.id;
      return archivedId ? [archivedId] : undefined;
    }
    if (statusFilters && statusFilters.length > 0) return statusFilters;
    return snapshot?.filter(s => s.kind !== 'ARCHIVED').map(s => s.id);
  }, [archived, statusFilters, statusesQuery.data]);

  // There is no enum fallback anymore: until the snapshot resolves ids the
  // query stays disabled, so a missing snapshot can't send an empty filter
  // that would leak archived tickets into the list. The wait keeps the URL's
  // cursor: a reload on page 3 reads page 3 once the ids are in.
  const waitingForStatusIds = !statusIds?.length;

  // Everything a cursor depends on; the page's variables are appended per page.
  const queryKey = dialogsQueryKeys.list({
    archived,
    search,
    statusFilters,
    statusIds,
    organizationIds,
    deviceIds,
    requesterIds,
    assigneeIds,
    tagIds,
    unreadOnly,
    types,
    withType,
    sort,
    pageSize: TICKETS_PAGE_SIZE,
  });

  const list = useQueryPage<TicketsPage>({
    queryKey,
    // The list's place (open or archived, one device's, one customer's): a filter, search or page move inside it keeps
    // the rows on screen, dimmed, until the answer lands.
    scope: { archived: !!archived, deviceIds, organizationIds, requesterIds },
    pager,
    prefix,
    enabled: enabled && !waitingForStatusIds,
    fetchPage: (page, signal) =>
      ticketService.fetchTicketsPage(
        {
          statusIds: statusIds ?? [],
          search: search || undefined,
          organizationIds: organizationIds?.length ? organizationIds : undefined,
          deviceIds: deviceIds?.length ? deviceIds : undefined,
          requesterIds: requesterIds?.length ? requesterIds : undefined,
          assigneeIds: assigneeIds?.length ? assigneeIds : undefined,
          tagIds: tagIds?.length ? tagIds : undefined,
          unreadOnly: unreadOnly || undefined,
          types: types?.length ? types : undefined,
          sort: sort ?? undefined,
          page,
          withType,
        },
        signal,
      ),
    pageInfo: page => page.pageInfo,
    rowCount: page => page.dialogs.length,
  });
  // A read of this list is out (a Retry after a failure among them): the list draws its loading state, not the error.
  const fetching = useIsFetching({ queryKey }) > 0;

  // A failed snapshot fetch keeps the tickets query disabled, so surface that
  // error the same way — otherwise the list would just spin forever. A failed
  // refresh of a page on screen keeps that page: only a list with nothing to
  // show fails.
  const statusesFailed = waitingForStatusIds && statusesQuery.isError;
  const failure = list.data === undefined ? (list.error ?? (statusesFailed ? statusesQuery.error : null)) : null;
  const retrying = failure !== null && (fetching || statusesQuery.isFetching);
  const error = retrying ? null : failure;
  // Retry reads what failed: the status ids (the list waits for them, it must never run without), else the page.
  const refetch = () => (statusesFailed ? statusesQuery.refetch() : list.refetch());

  useEffect(() => {
    if (error) {
      toast({
        title: 'Failed to Load Tickets',
        description: error.message,
        variant: 'destructive',
      });
    }
  }, [error, toast]);

  return {
    /** The rows on screen: the page asked for, or the previous one while it is read. */
    dialogs: list.data?.dialogs ?? NO_TICKETS,
    /** The server's count of everything the filter and search match, across every page. */
    filteredCount: list.data?.filteredCount ?? 0,
    /** No page to show yet (the first read, a new filter, the status ids, a Retry): the list draws its loading state. */
    isLoading: error === null && (list.isLoading || retrying || waitingForStatusIds),
    /** The next page is read and the rows on screen are the previous page's: the list dims them, the pager waits. */
    isPending: list.isPending,
    error: error?.message ?? null,
    /** The error state's Retry: the page again (the same cursor), or the status ids the list waits for. */
    refetch,
    /** `LiveTable`'s `pager`; `null` while there is no page yet. */
    pager: list.pager,
    /** `LiveTable`'s `refresh`. */
    refresh: list.refresh,
  };
}
