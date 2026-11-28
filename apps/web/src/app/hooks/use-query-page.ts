'use client';

import type {
  CursorPageInfo,
  CursorPagerFooterProps,
  CursorPagerVariables,
  UseCursorPagerReturn,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { type QueryKey, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { isCursorRefusalError } from '@/app/components/shared/stale-cursor-boundary';
import { sessionPollMeta, sessionRetry } from '@/lib/session-poll';
import { useAutoRefresh, type UseAutoRefreshReturn } from './use-auto-refresh';

interface UseQueryPageOptions<TPage> {
  /**
   * The list's key WITHOUT the page: everything a cursor depends on (filters, search, sort, scope). The page's
   * variables are appended, and the previous page stays on screen only while this part is the same.
   */
  queryKey: QueryKey;
  /** The URL's pager (`useCursorPager`): its variables say which page to read, its checks drop a stale cursor. */
  pager: UseCursorPagerReturn;
  /** Read one page with the pager's variables (`first/after`, or `last/before` on a list that pages back). */
  fetchPage: (page: CursorPagerVariables, signal: AbortSignal) => Promise<TPage>;
  /** The page's `pageInfo`, as it came back. */
  pageInfo: (page: TPage) => CursorPageInfo | null | undefined;
  /** Rows on the page, as it came back. */
  rowCount: (page: TPage) => number;
  /** The list waits (an id or a status list not known yet): nothing is read and nothing is dropped. */
  enabled?: boolean;
  /** The list's URL prefix: its auto-refresh interval sits beside its filters. */
  prefix?: string;
  staleTime?: number;
  /** Retries of a failed read, not counting a refused cursor (never retried). Default 2. */
  retry?: number;
}

export interface UseQueryPageReturn<TPage> {
  /** The page on screen: the one asked for, or the previous one while the next is read. */
  data: TPage | undefined;
  /** No page to show yet (the first read, or a new scope): the list draws its loading state. */
  isLoading: boolean;
  /** The rows on screen are the previous page's while the next is read: dimmed, the pager waits. */
  isPending: boolean;
  error: Error | null;
  /** Read the page on screen again, from the network (a mutation, an event). */
  refetch: () => Promise<unknown>;
  /** `LiveTable`'s `pager`; `null` while there is no page yet. */
  pager: CursorPagerFooterProps | null;
  /** `LiveTable`'s `refresh`. */
  refresh: UseAutoRefreshReturn['control'];
}

/**
 * A cursor-paged list read through react-query (a raw-POST API such as `/chat/graphql`): one query per page, with the
 * previous page kept on screen while the next loads, the auto-refresh timer, and the drop of a cursor the server did
 * not take. A cursor is dropped only on an answer for the page it asked for: an empty page 2+ (or one that says it has
 * nothing before it, on a list whose `hasPreviousPage` is reliable), or a refused cursor (`INVALID_CURSOR`). A list that
 * waits, a read in flight and a failed read (offline, 5xx, a session pause) keep the cursor: the list shows its error,
 * and Retry reads the same page.
 */
export function useQueryPage<TPage>({
  queryKey,
  pager,
  fetchPage,
  pageInfo,
  rowCount,
  enabled = true,
  prefix,
  staleTime = 60_000,
  retry = 2,
}: UseQueryPageOptions<TPage>): UseQueryPageReturn<TPage> {
  const page = pager.variables;
  const scope = JSON.stringify(queryKey);
  const query = useQuery({
    queryKey: [...queryKey, page],
    queryFn: ({ signal }) => fetchPage(page, signal),
    enabled,
    staleTime,
    // The page on screen stays while the next one of the SAME list is read; a new filter, search or scope shows the
    // list's loading state instead of the old rows under the new filter.
    placeholderData: (previous, previousQuery) =>
      previousQuery && JSON.stringify(previousQuery.queryKey.slice(0, -1)) === scope ? previous : undefined,
    retry: sessionRetry((failureCount, error) => !isCursorRefusalError(error) && failureCount < retry),
    meta: sessionPollMeta,
  });

  const answered = query.isSuccess && !query.isPlaceholderData ? query.data : undefined;
  const refused = !!pager.cursor && isCursorRefusalError(query.error);
  const stale = refused || (answered !== undefined && pager.isStale(pageInfo(answered), rowCount(answered)));
  const { dropCursor } = pager;
  useEffect(() => {
    if (stale) dropCursor();
  }, [stale, dropCursor]);

  const { refetch } = query;
  const { control } = useAutoRefresh({ prefix, refetch: () => refetch({ throwOnError: false }) });

  const data = query.data;
  return {
    data,
    isLoading: data === undefined && (query.isPending || query.isFetching) && !query.isError,
    isPending: query.isPlaceholderData && query.isFetching,
    error: refused ? null : query.error,
    refetch: () => refetch({ throwOnError: false }),
    pager: data === undefined ? null : pager.footerProps(pageInfo(data)),
    refresh: control,
  };
}
