'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { SearchIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { DataTable, Input, PageLayout, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CURSOR_PAGER_KEYS,
  type CursorPagerVariables,
  prefixedParamName,
  useApiParams,
  useCursorPager,
  type UseCursorPagerReturn,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { profilesTableQuery as ProfilesTableQueryType } from '@/__generated__/profilesTableQuery.graphql';
import { ContentErrorBoundary, NO_ITEMS, useRetryKey } from '@/app/components/shared';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { MdmProfileStatus } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { routes } from '@/lib/routes';
import { admitsBuiltInRow } from './disk-encryption-contract';
import { ProfileDefaultsDialog } from './profile-defaults-dialog';
import { toProfileListItem } from './profile-row';
import { PROFILES_PAGE_SIZE, type ProfilesFilter, ProfilesRows } from './profiles-rows';
import { useDiskEncryptionListRow } from './use-disk-encryption-list-row';

/**
 * One page of profiles per request, searched and filtered by the server, its cursor in the URL (no `@connection`: a
 * cursor from a link must read exactly its page). Pages back on the server (`last` / `before`).
 */
const profilesTableQuery = graphql`
  query profilesTableQuery(
    $search: String
    $filter: MdmProfileFilterInput
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    mdmProfilesConnection(
      platform: WINDOWS
      search: $search
      filter: $filter
      first: $first
      after: $after
      last: $last
      before: $before
    ) {
      edges {
        node {
          ...profileRow_profile
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      filteredCount
      organizationIds
    }
  }
`;

/** The auto-refresh interval's prefix (`profilesRefresh`), kept across a tab switch as the other tabs keep theirs. */
const REFRESH_PREFIX = 'profiles';
const PAGER_PREFIX = 'profileConnection';
/** The pager's keys (`profileConnectionCursor`, …) and the filters: the page's tab switch clears them. */
const PROFILES_PAGER_PARAMS = CURSOR_PAGER_KEYS.map(key => prefixedParamName(PAGER_PREFIX, key));
const CUSTOMERS_PARAM = 'profilesCustomers';
const STATUSES_PARAM = 'profilesStatuses';
export const PROFILES_RESET_PARAMS = [...PROFILES_PAGER_PARAMS, CUSTOMERS_PARAM, STATUSES_PARAM];

interface ProfilesQuery {
  search: string;
  filter: ProfilesFilter;
}

interface ProfilesPageProps {
  query: ProfilesQuery;
  pager: UseCursorPagerReturn;
  /** Deferred with the query: they lag the URL while the next page is read, so the page on screen stays. */
  pageVariables: CursorPagerVariables;
  isPending: boolean;
  /** The URL's filter, live: the funnels show it at once, while the page on screen is still the deferred one's. */
  liveFilter: ProfilesFilter;
  onFilterChange: (next: ProfilesFilter) => void;
}

/** The Configuration Profiles tab: search, the Customers and Status filters, and the profiles one page at a time. */
export function ProfilesTable() {
  const router = useRouter();
  const requires = usePermissionRequirement('DEVICES_MANAGE');
  const defaultsRequires = useEveryCustomerRequirement('DEVICES_MANAGE');
  // The Monitoring page owns `search` across its tabs (a tab switch clears it), so the box writes it to the URL. A
  // search or a filter drops the tab's cursor in the same write.
  const { params, setParams } = useApiParams(
    {
      search: { type: 'string', default: '' },
      [CUSTOMERS_PARAM]: { type: 'array', default: [] },
      [STATUSES_PARAM]: { type: 'array', default: [] },
    },
    { resetKeys: PROFILES_PAGER_PARAMS, resetHistory: 'push' },
  );
  const { search, setSearch } = useSearchParam(params.search, value => setParams({ search: value }), 300);
  const customers = params[CUSTOMERS_PARAM];
  const statuses = params[STATUSES_PARAM];
  // Memoized for its identity, not for speed: `useDeferredQuery` tells a pending refetch by comparing references.
  const filter = useMemo<ProfilesFilter>(
    () => ({ organizationIds: customers, statuses: knownValues(MdmProfileStatus, statuses) }),
    [customers, statuses],
  );
  const pager = useCursorPager({
    prefix: PAGER_PREFIX,
    pageSize: PROFILES_PAGE_SIZE,
    ...PAGED_LISTS.mdmProfiles,
    resetOn: JSON.stringify([params.search, filter]),
  });
  // A pasted name can carry invisible spaces; the server matches what is left.
  const { deferredFilters, deferredSearch, deferredPage, isPending } = useDeferredQuery(
    filter,
    params.search.trim(),
    pager.variables,
  );
  return (
    <PageLayout
      title="Configuration Profiles"
      actions={[
        { label: 'Add Profile', variant: 'accent', requires, onClick: () => router.push(routes.monitoring.profileNew) },
      ]}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      {/* The search pins with the column header under it (the card rows scroll with the page). */}
      <DataTable.Frame className="flex flex-col gap-[var(--spacing-system-l)]">
        <DataTable.Frame.Toolbar className="-my-[var(--spacing-system-l)] flex flex-col gap-[var(--spacing-system-s)] py-[var(--spacing-system-l)] content-md:flex-row content-md:items-center">
          <div className="min-w-0 flex-1">
            <Input
              userValue
              aria-label="Search configuration profiles"
              placeholder="Search for Configuration Profiles"
              value={search}
              onChange={event => setSearch(event.target.value)}
              startAdornment={<SearchIcon />}
            />
          </div>
          <ProfileDefaultsDialog requires={defaultsRequires} />
        </DataTable.Frame.Toolbar>
        <ContentErrorBoundary
          message="Couldn't load configuration profiles."
          resetKey={JSON.stringify([deferredSearch, deferredFilters])}
        >
          <StaleCursorBoundary cursor={readCursor(deferredPage)} onStaleCursor={pager.dropCursor}>
            <ProfilesLoading
              query={{ search: deferredSearch, filter: deferredFilters }}
              liveFilter={filter}
              pager={pager}
              pageVariables={deferredPage}
              isPending={isPending}
              onFilterChange={next =>
                setParams(
                  { [CUSTOMERS_PARAM]: [...next.organizationIds], [STATUSES_PARAM]: [...next.statuses] },
                  { history: 'push' },
                )
              }
            />
          </StaleCursorBoundary>
        </ContentErrorBoundary>
      </DataTable.Frame>
    </PageLayout>
  );
}

/** The rows' loading boundary, the whole output of its own component (the loading standard). */
function ProfilesLoading(props: ProfilesPageProps) {
  return (
    <LoadingSuspense label="Loading configuration profiles">
      <ProfilesReader {...props} />
    </LoadingSuspense>
  );
}

function ProfilesReader(props: ProfilesPageProps) {
  // The loaded table's row above the rows: the pager waiting and the auto-refresh picker.
  const controls = useLoadingPagedTable(REFRESH_PREFIX);
  if (useLoadingScope()) {
    return (
      <ProfilesRows
        page={{ rows: NO_ITEMS, totalCount: 0, customerIds: NO_ITEMS, ...controls }}
        filter={props.liveFilter}
        onFilterChange={props.onFilterChange}
        isPending={false}
        loading
      />
    );
  }
  return <ProfilesQueryReader {...props} />;
}

function ProfilesQueryReader({
  query,
  liveFilter,
  pager,
  pageVariables,
  isPending,
  onFilterChange,
}: ProfilesPageProps) {
  const retryKey = useRetryKey();
  // A profile saved, deleted or retried here, or changed by Mingo: the page is read again.
  const changed = useListRefreshEpoch('mdmProfiles');
  const variables = {
    search: query.search || null,
    filter: { organizationIds: [...query.filter.organizationIds], statuses: [...query.filter.statuses] },
    ...pageVariables,
  };
  const data = useLazyLoadQuery<ProfilesTableQueryType>(profilesTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetchPage = useRefetchPage<ProfilesTableQueryType>(profilesTableQuery, variables);
  // The built-in profile is not one of the connection's: it heads the first page when the search and filters let it.
  const { row: builtIn, refetch: refetchBuiltIn } = useDiskEncryptionListRow();
  const refetch = refetchBuiltIn
    ? () => Promise.all([refetchPage(), refetchBuiltIn()]).then(() => undefined)
    : refetchPage;
  const { edges, pageInfo, filteredCount, organizationIds } = data.mdmProfilesConnection;
  const paged = usePagedTable({
    pager,
    pageInfo,
    rowCount: edges.length,
    prefix: REFRESH_PREFIX,
    refetch,
    isPending,
  });
  const shown = builtIn && admitsBuiltInRow(builtIn, query) ? builtIn : null;
  const rows = edges.map(({ node }) => toProfileListItem(node));
  return (
    <ProfilesRows
      page={{
        rows: shown && !pageInfo.hasPreviousPage ? [shown, ...rows] : rows,
        totalCount: filteredCount + (shown ? 1 : 0),
        customerIds: builtIn ? [...new Set([...organizationIds, ...builtIn.organizationIds])] : organizationIds,
        pager: paged.pager,
        refresh: paged.refresh,
      }}
      filter={liveFilter}
      onFilterChange={onFilterChange}
      isPending={isPending}
      loading={false}
    />
  );
}
