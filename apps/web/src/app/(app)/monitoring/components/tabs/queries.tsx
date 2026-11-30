'use client';

import {
  BracketCurlyEllipsisVrIcon,
  DatabaseIcon,
  HourglassClockIcon,
  PlusCircleIcon,
  SearchIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Input, LoadingWhen, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, prefixedParamName, useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import {
  EmptyState,
  formatQueryInterval,
  onboardingGuideButton,
  oneLineEmptyState,
  QueriesTable,
  type QueryTableRow,
  SectionLoadError,
} from '@/app/components/shared';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import { useClientPager } from '@/app/hooks/use-client-pager';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { loadErrorProps } from '@/lib/query-state';
import { routes } from '@/lib/routes';
import { ConfirmDeleteMonitoringModal } from '../../components/confirm-delete-monitoring-modal';
import { QUERIES_TABLE_SETTINGS } from '../../components/monitoring-table-settings';
import { useQueries } from '../../hooks/use-queries';
import type { Query } from '../../types/queries.types';

const PAGE_SIZE = 20;

/**
 * The tab's pager keys (`queriesCursor`, `queriesPage`, `queriesDir`), beside its refresh key: the Policies tab
 * shares the page's URL. The page's tab switch clears them (`QUERIES_PAGER_PARAMS`).
 */
const PAGER_PREFIX = 'queries';
export const QUERIES_PAGER_PARAMS = CURSOR_PAGER_KEYS.map(key => prefixedParamName(PAGER_PREFIX, key));

// One literal for both the strip above the table and the table's own empty
// slot — they say the same thing and must not drift apart.
const LOAD_ERROR_MESSAGE = "Couldn't load queries.";

export function Queries() {
  const router = useRouter();

  // A search drops the tab's cursor in the same URL write (one history entry on page 2+, so Back returns to it).
  const { params, setParams } = useApiParams(
    { search: { type: 'string', default: '' } },
    { resetKeys: QUERIES_PAGER_PARAMS, resetHistory: 'push' },
  );

  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();
  // The table the `data-table-grid` flag picks. Until the flag answers the table is in a loading scope.
  const tableGate = useTableGridGate();

  // Local search keeps typing responsive; the shared hook debounces the write to
  // the URL param so we don't navigate the router (and re-filter) on every keystroke.
  const { search, setSearch } = useSearchParam(params.search, value => setParams({ search: value }), 300);
  // The rows are narrowed by the URL's search, not the box's debounced value: the write that carries a new search
  // drops the cursor, so the narrowed list and the page it shows change in one navigation.
  const term = params.search.trim();

  const { queries, isLoading, isOffline, canClaimEmpty, error, refetch, deleteQuery } = useQueries();
  // The list is read whole: a tick reads it again silently, under the tab's own key (`queriesRefresh`) beside the
  // Policies tab's.
  const { control: refresh } = useAutoRefresh({ prefix: PAGER_PREFIX, refetch: () => refetch() });
  const [queryToDelete, setQueryToDelete] = useState<Query | null>(null);

  const filteredQueries = useMemo(() => {
    if (!term) return queries;

    const searchLower = term.toLowerCase();
    return queries.filter(
      query => query.name.toLowerCase().includes(searchLower) || query.description.toLowerCase().includes(searchLower),
    );
  }, [queries, term]);

  // First · Prev · Next over the list in hand, the page's offset in the URL. Until the list has answered (or after it
  // failed) there is nothing to page: the cursor is kept, so a reload or Retry lands on the same page.
  const { pageRows, pager } = useClientPager(canClaimEmpty ? filteredQueries : undefined, {
    prefix: PAGER_PREFIX,
    pageSize: PAGE_SIZE,
    resetOn: params.search,
  });

  const rowActions = useCallback(
    (query: Query) => [
      {
        label: 'Query Details',
        onClick: () => router.push(routes.monitoring.query(query.id)),
      },
      {
        label: 'Delete Query',
        onClick: () => setQueryToDelete(query),
      },
    ],
    [router],
  );

  // Map the fleet-wide Query model into the shared table's normalized view-model.
  const rows = useMemo<QueryTableRow[]>(
    () =>
      pageRows.map(query => ({
        id: String(query.id),
        name: query.name,
        description: query.description,
        frequencyLabel: formatQueryInterval(query.interval),
        actions: rowActions(query),
        href: routes.monitoring.query(query.id),
      })),
    [pageRows, rowActions],
  );

  const handleAddQuery = useCallback(() => {
    router.push(routes.monitoring.queryNew);
  }, [router]);

  // `canClaimEmpty` is the shared precondition (see `lib/query-state.ts`): data
  // arrived and nothing is obscuring it. Without it a failed or offline load —
  // both of which leave the list at length zero — renders "no queries yet"
  // underneath the error strip.
  const showEmptyState = canClaimEmpty && !term && queries.length === 0;

  const actions = useMemo(
    () => [
      {
        label: 'Add Query',
        variant: (showEmptyState ? 'accent' : 'outline') as 'accent' | 'outline',
        icon: (
          <PlusCircleIcon
            size={24}
            className={showEmptyState ? 'text-ods-text-on-accent' : 'text-ods-text-secondary'}
          />
        ),
        onClick: handleAddQuery,
      },
    ],
    [handleAddQuery, showEmptyState],
  );

  const guideButton = onboardingGuideButton('queries');

  return (
    <PageLayout title="Queries" actions={actions} className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]">
      {(error || isOffline) && <SectionLoadError {...loadErrorProps(isOffline, LOAD_ERROR_MESSAGE, () => refetch())} />}
      {showEmptyState ? (
        <EmptyState
          icon={<BracketCurlyEllipsisVrIcon />}
          title="No queries yet"
          description="Real-time questions you ask across your fleet (which devices have Chrome installed, who is on an outdated OS, which machines are low on disk) will be displayed here."
          actions={[
            { icon: <SearchIcon />, label: 'Get answers across all devices in seconds' },
            { icon: <DatabaseIcon />, label: 'Use SQL-like syntax or natural language via Mingo' },
            { icon: <HourglassClockIcon />, label: 'Save queries to rerun later or schedule them' },
          ]}
          {...guideButton}
        />
      ) : (
        <div className="flex flex-col gap-[var(--spacing-system-l)]" style={containerStyle}>
          <div
            ref={toolbarRef}
            className="sticky top-0 z-20 -my-[var(--spacing-system-l)] bg-ods-bg py-[var(--spacing-system-l)]"
          >
            <Input
              userValue
              placeholder="Search for Queries"
              value={search}
              onChange={e => setSearch(e.target.value)}
              startAdornment={<SearchIcon />}
            />
          </div>

          <LoadingWhen loading={tableGate === 'loading'}>
            <QueriesTable
              rows={rows}
              isLoading={isLoading}
              rowAsLink
              stickyHeaderOffset={stickyHeaderOffset}
              showRowCount
              pageSize={PAGE_SIZE}
              // The table has its own emptiness claim, and zero rows after a failed
              // or offline load would print "No queries found." under the strip
              // above. Same rule, one component down.
              emptyState={oneLineEmptyState(
                canClaimEmpty
                  ? term
                    ? `No queries found matching "${term}". Try adjusting your search.`
                    : 'No queries found.'
                  : loadErrorProps(isOffline, LOAD_ERROR_MESSAGE).message,
              )}
              // The grid table is the page's scroll area: it fills the height under the search.
              layout={tableLayoutFor(tableGate)}
              maxHeight="fill"
              settings={QUERIES_TABLE_SETTINGS}
              refresh={refresh}
              // The page's range over the whole narrowed list, and First · Prev · Next. A failed read has no page to
              // show: no pager under the error strip.
              pager={error || isOffline ? undefined : pager}
              totalCount={filteredQueries.length}
            />
          </LoadingWhen>
        </div>
      )}
      <ConfirmDeleteMonitoringModal
        open={!!queryToDelete}
        onOpenChange={open => {
          if (!open) setQueryToDelete(null);
        }}
        itemName={queryToDelete?.name ?? ''}
        itemType="query"
        onConfirm={() => {
          if (queryToDelete) {
            deleteQuery(queryToDelete.id, {
              onSuccess: () => setQueryToDelete(null),
            });
          }
        }}
      />
    </PageLayout>
  );
}
