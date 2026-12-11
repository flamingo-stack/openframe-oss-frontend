'use client';

import type { DateRange } from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CURSOR_PAGER_KEYS,
  type CursorPagerVariables,
  useApiParams,
  useCursorPager,
  type UseCursorPagerReturn,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo, useState } from 'react';
import type {
  AuditEventFilterInput,
  auditLogTableQuery as AuditLogTableQueryType,
} from '@/__generated__/auditLogTableQuery.graphql';
import { forwardPage } from '@/app/hooks/forward-page';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { toDayParam } from '@/lib/date-filter-params';
import { PAGED_LISTS } from '@/lib/paged-lists';
import {
  AUDIT_PAGE_SIZE,
  AUDIT_PARAM_PREFIX,
  AUDIT_PARAM_RESET,
  AUDIT_PARAM_SCHEMA,
  type AuditChip,
  type AuditFilterColumn,
  auditListFilter,
  type AuditSelections,
  auditSelectionsFrom,
  type AuditTime,
  auditTimeBounds,
  auditTimeWindow,
  clampAuditSearch,
  DEFAULT_AUDIT_TIME,
  hasAuditNarrowing,
} from '../lib/audit-filters';
import { type AuditListPlace, placeListFilter, placeSelections } from '../lib/audit-place';

/** What the table reads, as one value: the query's variables, the Refresh count, and whether anything narrows it. */
export interface AuditListQuery {
  variables: AuditLogTableQueryType['variables'];
  /** Refresh presses: a new read of the same variables. */
  refresh: number;
  /** A search or a filter (Time included) narrows the list: an empty answer offers "Clear filters". */
  narrowed: boolean;
}

const FIRST_PAGE: CursorPagerVariables = { first: AUDIT_PAGE_SIZE, after: null, last: null, before: null };

/** The value a JSON key spells: a new object only when the key changes. */
function useParsedKey<T>(key: string): T {
  // Memoized for its identity, not for speed: `useDeferredQuery` tells a pending read by reference.
  return useMemo(() => JSON.parse(key) as T, [key]);
}

export interface AuditLogQueryState {
  /** The funnels' ticks, the time and the search as the URL will hold them (the last write: a tick shows at once). */
  selections: AuditSelections;
  /** The time and the custom range's days as the list reads them: held to the last 92 days (`auditTimeWindow`). */
  time: AuditTime;
  customRange: DateRange | undefined;
  /** The search the query sends: cut at 200 characters, trimmed. */
  search: string;
  /** The list's filter now, a place's fixed part included (the funnels read their counts under it, without `topLevelOnly`). */
  filter: AuditEventFilterInput;
  /** "Now" for the Time presets, as last taken. */
  anchorAt: number;
  pager: UseCursorPagerReturn;
  /** Deferred: lags the URL while the next page is read. */
  query: AuditListQuery;
  isPending: boolean;
  /** The search box's text (typed, not yet in the URL). */
  searchInput: string;
  setSearchInput: (value: string) => void;
  changeSelections: (next: Record<AuditFilterColumn, string[]>) => void;
  changeTime: (next: AuditTime) => void;
  changeCustomRange: (range: DateRange | undefined) => void;
  removeChip: (value: AuditChip['value']) => void;
  clearAll: () => void;
  /** Read the newest events: the first page, the window counted from now. */
  refresh: () => void;
}

/**
 * The audit list's URL state (under the `audit` prefix) and the query it amounts to.
 *
 * "Now" for the Time presets is taken when the viewer changes what the list reads (a filter, the time, the search, a
 * chip, Clear All) or presses Refresh, never per render: a preset's `occurredFrom` stays put between those. The query
 * reads the last URL write this list issued (`pendingParams`), so the new window and the new narrowing land in one
 * render and one request; the page is the first one until that write lands (it clears the cursor in the same write).
 *
 * On a place (`place`) the list reads only the ticks of the funnels it shows, and the place's own events; without the
 * place's toolbar it reads the default window, unsearched, whatever the URL says.
 */
export function useAuditLogQuery(place?: AuditListPlace): AuditLogQueryState {
  const { params, pendingParams, setParams } = useApiParams(AUDIT_PARAM_SCHEMA, {
    prefix: AUDIT_PARAM_PREFIX,
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  const [anchor, setAnchor] = useState(() => ({ at: Date.now(), refreshes: 0 }));
  const moveAnchor = () => {
    const at = Date.now();
    setAnchor(previous => ({ ...previous, at }));
  };

  // The safety net for a cursor issued under other filters: the URL's narrowing, and Refresh (back to page 1). Never
  // the last write's: that write clears the cursor itself, and a second write here would race it.
  const pager = useCursorPager({
    prefix: AUDIT_PARAM_PREFIX,
    pageSize: AUDIT_PAGE_SIZE,
    ...PAGED_LISTS.auditEvents,
    resetOn: JSON.stringify([params, anchor.refreshes]),
  });

  const selections = placeSelections(auditSelectionsFrom(pendingParams), place);
  const toolbar = place?.toolbar ?? true;
  // A custom range from a link is held to the last 92 days here, once, for the Time control, the chip and the query.
  const { time, customRange } = toolbar
    ? auditTimeWindow(pendingParams, anchor.at)
    : { time: DEFAULT_AUDIT_TIME, customRange: undefined };
  const search = toolbar ? clampAuditSearch(pendingParams.search).trim() : '';
  const filter = placeListFilter(
    auditListFilter(selections, auditTimeBounds(time, customRange, anchor.at), search),
    place,
  );
  // A write of this list is on its way: it clears the cursor, so the page is the first one already.
  const writing = JSON.stringify(pendingParams) !== JSON.stringify(params);
  const page = forwardPage(writing ? FIRST_PAGE : pager.variables, AUDIT_PAGE_SIZE);
  const query = useParsedKey<AuditListQuery>(
    JSON.stringify({
      variables: { filter, search: search || null, ...page },
      refresh: anchor.refreshes,
      narrowed: hasAuditNarrowing(selections, search, time, customRange),
    } satisfies AuditListQuery),
  );
  // Deferred: a new search, filter, page or Refresh keeps the rows on screen, dimmed, while the next ones are read.
  const { deferredFilters: deferredQuery, isPending } = useDeferredQuery(query, '');

  // The box keeps the typed search; the debounced value goes to the URL, and the window moves with it.
  const { search: searchInput, setSearch } = useSearchParam(
    params.search,
    value => {
      if (value === pendingParams.search) return;
      if (value.trim() !== pendingParams.search.trim()) moveAnchor();
      setParams({ search: value });
    },
    300,
  );

  const changeTime = (next: AuditTime) => {
    moveAnchor();
    setParams({ time: next, from: '', to: '' });
  };

  return {
    selections,
    time,
    customRange,
    search,
    filter,
    anchorAt: anchor.at,
    pager,
    query: deferredQuery,
    isPending,
    searchInput,
    setSearchInput: value => setSearch(clampAuditSearch(value)),
    changeSelections: next => {
      moveAnchor();
      setParams(next);
    },
    changeTime,
    changeCustomRange: range => {
      moveAnchor();
      setParams({
        time: 'custom',
        from: range?.from ? toDayParam(range.from) : '',
        to: range?.to ? toDayParam(range.to) : '',
      });
    },
    removeChip: value => {
      if (value !== 'time') {
        moveAnchor();
        setParams({ [value]: [] } as Partial<Record<AuditFilterColumn, string[]>>);
      } else {
        changeTime(DEFAULT_AUDIT_TIME);
      }
    },
    clearAll: () => {
      moveAnchor();
      setSearch('');
      setParams(AUDIT_PARAM_RESET);
    },
    refresh: () => {
      const at = Date.now();
      setAnchor(previous => ({ at, refreshes: previous.refreshes + 1 }));
    },
  };
}
