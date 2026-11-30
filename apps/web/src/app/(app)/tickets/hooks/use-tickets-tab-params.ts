'use client';

import { CURSOR_PAGER_KEYS, useApiParams, useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { TICKETS_PAGE_SIZE } from './use-tickets-query';

/**
 * The URL prefix of a ticket list in a detail page's tab (a device's, a customer's): `ticketsSearch`, `ticketsCursor`,
 * `ticketsPage`, `ticketsDir`, `ticketsRefresh`. The page's own params and its other tabs' lists keep theirs.
 */
export const TICKETS_TAB_PREFIX = 'tickets';

const TAB_SCHEMA = { search: { type: 'string', default: '' } } as const;

/**
 * A Tickets tab's search and page, in the URL under {@link TICKETS_TAB_PREFIX}. A new search drops the tab's cursor in
 * the same URL write (one history entry on page 2+); the tab's list keeps the board order (`order ASC`), so its cursor
 * depends on the search alone.
 */
export function useTicketsTabParams() {
  const { params, setParam } = useApiParams(TAB_SCHEMA, {
    prefix: TICKETS_TAB_PREFIX,
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  const pager = useCursorPager({
    prefix: TICKETS_TAB_PREFIX,
    pageSize: TICKETS_PAGE_SIZE,
    ...PAGED_LISTS.tickets,
    resetOn: JSON.stringify(params),
  });
  // The box keeps typing responsive; the shared hook debounces it into the URL.
  const { search, setSearch } = useSearchParam(params.search, value => setParam('search', value), 300);

  return {
    /** The search box's value (runs ahead of the URL by the debounce). */
    search,
    setSearch,
    /** The search the list is read with: the URL's, written with the cursor drop. */
    querySearch: params.search,
    pager,
    prefix: TICKETS_TAB_PREFIX,
  };
}
