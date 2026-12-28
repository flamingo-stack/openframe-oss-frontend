'use client';

import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { queryState } from '@/lib/query-state';
import {
  ASSIGNED_ITEMS_QUERY_KEY,
  type AssignedItemsPayload,
  type AssignedItemsResult,
  fetchAssignedItems,
} from './use-assigned-items';

/**
 * The tickets linked to an incident group (item INSIGHT_GROUP → target TICKET): the ticket rule's, and Create
 * Ticket's when it is filed with `insightGroupId`. `insightGroupId` is the RAW group id, sent as is: the server
 * refuses an `InsightGroup` global id here, and `ensureGlobalId` would encode it as an `Insight` — which is also why
 * INSIGHT_GROUP is not an `AssignmentItemType`. Keyed under `ASSIGNED_ITEMS_QUERY_KEY`, so a write to assignments
 * reads it again.
 */
export function useInsightGroupTickets(insightGroupId: string | null): UseQueryResult<AssignedItemsPayload, Error> {
  return useQuery({
    queryKey: [...ASSIGNED_ITEMS_QUERY_KEY, 'INSIGHT_GROUP', insightGroupId, 'TICKET'],
    queryFn: () => fetchAssignedItems(insightGroupId as string, 'TICKET'),
    enabled: !!insightGroupId,
    staleTime: 30_000,
  });
}

function unionBy<T>(key: (item: T) => string, first: readonly T[] = [], second: readonly T[] = []): T[] {
  const seen = new Set(first.map(key));
  return [...first, ...second.filter(item => !seen.has(key(item)))];
}

/**
 * A finding's assigned items with its incident group's tickets added: the finding's first, then the group's it does
 * not already carry, so a ticket linked to both shows once. The group read's loading and failure count as the TICKET
 * kind's own. A disabled group read (no group) changes nothing.
 *
 * Never writes into `assigned`: it is the cached `combine` result of `useAssignedItems`, its lists react-query's data.
 */
export function withGroupTickets(
  assigned: AssignedItemsResult,
  group: UseQueryResult<AssignedItemsPayload, Error>,
): AssignedItemsResult {
  if (group.isPending && group.fetchStatus === 'idle') return assigned;
  // Only `isOffline` and `error`: its `isLoading` is true for a disabled read; react-query's own answers that.
  const { isOffline, error } = queryState(group);
  const failed = isOffline || error !== null;
  const refs = unionBy(ref => ref.id, assigned.value.TICKET, group.data?.refs);
  const tickets = unionBy(ticket => ticket.id, assigned.tickets, group.data?.tickets);
  return {
    ...assigned,
    value: refs.length ? { ...assigned.value, TICKET: refs } : { ...assigned.value },
    tickets: tickets.length ? tickets : undefined,
    isLoading: assigned.isLoading || group.isLoading,
    loadingTypes: group.isLoading ? { ...assigned.loadingTypes, TICKET: true } : { ...assigned.loadingTypes },
    // As `combineAssignedItems` reads a kind's own query.
    isReady: assigned.isReady && !(group.isPending && group.fetchStatus !== 'idle') && !group.isError,
    isOffline: assigned.isOffline || isOffline,
    failedTypes: failed ? { ...assigned.failedTypes, TICKET: true } : { ...assigned.failedTypes },
    loadFailed: assigned.loadFailed || failed,
    retry: () => {
      assigned.retry();
      if (group.isError) void group.refetch();
    },
  };
}
