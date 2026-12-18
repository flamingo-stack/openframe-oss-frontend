'use client';

import { CURSOR_PAGER_KEYS, useApiParams, useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { knownValues } from '@/lib/exhaustive-map';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { TICKET_TYPE, type TicketType } from '../types/dialog.types';
import { TICKETS_PAGE_SIZE } from './use-tickets-query';

/**
 * The URL prefix of a ticket list in a detail page's tab (a device's, a customer's): `ticketsSearch`, `ticketsCursor`,
 * `ticketsPage`, `ticketsDir`, `ticketsRefresh`, and on the customer's tab `ticketsType`. The page's own params and its
 * other tabs' lists keep theirs.
 */
export const TICKETS_TAB_PREFIX = 'tickets';

const TAB_SCHEMA = { search: { type: 'string', default: '' } } as const;
const TAB_SCHEMA_WITH_TYPE = defineParamSchema({ ...TAB_SCHEMA, type: { type: 'array', default: [] } });

const NO_TYPES: TicketType[] = [];

interface TicketsTabParamsOptions {
  /** The tab has a TYPE funnel (the customer's): `ticketsType` is read and written. */
  typeFilter?: boolean;
}

/**
 * A Tickets tab's search, its type funnel and its page, in the URL under {@link TICKETS_TAB_PREFIX}. A new search or
 * type pick drops the tab's cursor in the same URL write (one history entry on page 2+); the tab's list keeps the board
 * order (`order ASC`), so its cursor depends on the search and the types alone.
 */
export function useTicketsTabParams({ typeFilter = false }: TicketsTabParamsOptions = {}) {
  // A tab without the funnel (the device's) reads with today's schema, so a `ticketsType` in the URL is not even
  // parsed there and cannot move its pager. Typed as the wider schema for the setter: `params.type` is read only
  // under `typeFilter`, and the lib refuses a write to a key its schema lacks.
  const { params, setParam } = useApiParams(
    (typeFilter ? TAB_SCHEMA_WITH_TYPE : TAB_SCHEMA) as typeof TAB_SCHEMA_WITH_TYPE,
    { prefix: TICKETS_TAB_PREFIX, resetKeys: CURSOR_PAGER_KEYS, resetHistory: 'push' },
  );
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
    /** The TYPE funnel's ticks, the values this build knows (a stale or hand-edited URL sends no unknown type). */
    types: typeFilter ? knownValues(TICKET_TYPE, params.type) : NO_TYPES,
    /** Writes the TYPE funnel's ticks to the URL, with the cursor drop. */
    setTypes: (values: string[]) => setParam('type', values),
    pager,
    prefix: TICKETS_TAB_PREFIX,
  };
}
