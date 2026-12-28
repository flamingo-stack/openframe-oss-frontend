'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { MonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type AutoRefreshControlProps,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CURSOR_PAGER_KEYS,
  type CursorPagerFooterProps,
  type CursorPagerVariables,
  prefixedParamName,
  useApiParams,
  useCursorPager,
  type UseCursorPagerReturn,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { diskEncryptionDeviceTableQuery as DiskEncryptionDeviceTableQueryType } from '@/__generated__/diskEncryptionDeviceTableQuery.graphql';
import { multiColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import { ContentErrorBoundary, EmptyState, NO_ITEMS, useRetryKey } from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { forwardPage } from '@/app/hooks/forward-page';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { DiskEncryptionState } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { routes } from '@/lib/routes';
import { diskEncryptionDeviceColumns, STATES_FILTER } from './disk-encryption-device-columns';
import { CUSTOMERS_FILTER } from './profile-list-columns';
import { type ProfileResultRow, readProfileResultMachine } from './profile-result-row';
import { useProfileCustomers } from './use-profile-customers';

const PAGE_SIZE = 20;

/** One page of the PCs that must encrypt, failed first, forward only; the cursor is in the URL. */
const diskEncryptionDeviceTableQuery = graphql`
  query diskEncryptionDeviceTableQuery(
    $organizationIds: [String!]
    $states: [DiskEncryptionState!]
    $first: Int!
    $after: String
  ) {
    windowsDiskEncryptionDevices(organizationIds: $organizationIds, states: $states, first: $first, after: $after) {
      edges {
        node {
          machine {
            ...profileResultRow_machine
          }
          state
          error
          updatedAt
          incidentId
        }
      }
      pageInfo {
        endCursor
        hasNextPage
      }
      filteredCount
    }
  }
`;

const PAGER_PREFIX = 'devices';
const DEVICES_PAGER_PARAMS = CURSOR_PAGER_KEYS.map(key => prefixedParamName(PAGER_PREFIX, key));

interface DevicesFilter {
  organizationIds: readonly string[];
  states: readonly DiskEncryptionState[];
}

interface DevicesPageProps {
  /** The customers that must encrypt: the Customer filter's options. */
  customerIds: readonly string[];
  filter: DevicesFilter;
  /** The URL's filter, live: the funnels show it at once, while the page on screen is still the deferred one's. */
  liveFilter: DevicesFilter;
  onFilterChange: (next: DevicesFilter) => void;
  pager: UseCursorPagerReturn;
  pageVariables: CursorPagerVariables;
  isPending: boolean;
}

/** The PCs of the customers that must encrypt, one page at a time, by customer and BitLocker state. */
export function DiskEncryptionDeviceTable({ customerIds }: { customerIds: readonly string[] }) {
  const { params, setParams } = useApiParams(
    {
      [CUSTOMERS_FILTER]: { type: 'array', default: [] },
      [STATES_FILTER]: { type: 'array', default: [] },
    },
    { resetKeys: DEVICES_PAGER_PARAMS, resetHistory: 'push' },
  );
  const customers = params[CUSTOMERS_FILTER];
  const states = params[STATES_FILTER];
  // Memoized for its identity, not for speed: `useDeferredQuery` tells a pending refetch by comparing references.
  const filter = useMemo<DevicesFilter>(
    () => ({ organizationIds: customers, states: knownValues(DiskEncryptionState, states) }),
    [customers, states],
  );
  const pager = useCursorPager({
    prefix: PAGER_PREFIX,
    pageSize: PAGE_SIZE,
    ...PAGED_LISTS.diskEncryptionDevices,
    resetOn: JSON.stringify(filter),
  });
  const { deferredFilters, deferredPage, isPending } = useDeferredQuery(filter, '', pager.variables);

  return (
    <ContentErrorBoundary message="Couldn't load the devices." resetKey={JSON.stringify(deferredFilters)}>
      <StaleCursorBoundary cursor={readCursor(deferredPage)} onStaleCursor={pager.dropCursor}>
        <DiskEncryptionDevicesLoading
          customerIds={customerIds}
          filter={deferredFilters}
          liveFilter={filter}
          onFilterChange={next =>
            setParams({ [CUSTOMERS_FILTER]: [...next.organizationIds], [STATES_FILTER]: [...next.states] })
          }
          pager={pager}
          pageVariables={deferredPage}
          isPending={isPending}
        />
      </StaleCursorBoundary>
    </ContentErrorBoundary>
  );
}

/** The rows' loading boundary, the whole output of its own component (the loading standard). */
function DiskEncryptionDevicesLoading(props: DevicesPageProps) {
  return (
    <LoadingSuspense label="Loading devices">
      <DiskEncryptionDevicesReader {...props} />
    </LoadingSuspense>
  );
}

function DiskEncryptionDevicesReader(props: DevicesPageProps) {
  const controls = useLoadingPagedTable(PAGER_PREFIX);
  if (useLoadingScope())
    return (
      <DiskEncryptionDevicesRows {...props} rows={NO_ITEMS} totalCount={0} {...controls} isPending={false} loading />
    );
  return <DiskEncryptionDevicesQueryReader {...props} />;
}

function DiskEncryptionDevicesQueryReader(props: DevicesPageProps) {
  const { filter, pager, pageVariables, isPending } = props;
  const retryKey = useRetryKey();
  // The customers saved here, or Mingo's change: the page is read again.
  const changed = useListRefreshEpoch('mdmProfiles');
  const variables = {
    organizationIds: filter.organizationIds.length ? [...filter.organizationIds] : null,
    states: filter.states.length ? [...filter.states] : null,
    ...forwardPage(pageVariables, PAGE_SIZE),
  };
  const data = useLazyLoadQuery<DiskEncryptionDeviceTableQueryType>(diskEncryptionDeviceTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<DiskEncryptionDeviceTableQueryType>(diskEncryptionDeviceTableQuery, variables);
  const { edges, pageInfo, filteredCount } = data.windowsDiskEncryptionDevices;
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, prefix: PAGER_PREFIX, refetch, isPending });
  const rows = edges.map(({ node: { machine, ...device } }): ProfileResultRow => ({
    ...readProfileResultMachine(machine),
    profileId: null,
    status: device.state,
    detail: device.error ?? null,
    updatedAt: device.updatedAt ?? null,
    incidentId: device.incidentId ?? null,
  }));
  // Drawn from here, not by the page: the auto-refresh above stays mounted, so unless it is off the first PC to enroll
  // shows by itself.
  if (filteredCount === 0 && !variables.organizationIds && !variables.states)
    return (
      <EmptyState
        icon={<MonitorIcon className="size-6 text-ods-text-secondary" />}
        title="No devices yet"
        description="None of these customers has a Windows device in MDM yet."
      />
    );
  return (
    <DiskEncryptionDevicesRows
      {...props}
      rows={rows}
      totalCount={filteredCount}
      {...paged}
      isPending={isPending}
      loading={false}
    />
  );
}

function DiskEncryptionDevicesRows({
  customerIds,
  liveFilter,
  onFilterChange,
  rows,
  totalCount,
  pager,
  refresh,
  isPending,
  loading,
}: Pick<DevicesPageProps, 'customerIds' | 'liveFilter' | 'onFilterChange' | 'isPending'> & {
  rows: readonly ProfileResultRow[];
  totalCount: number;
  pager: CursorPagerFooterProps | null;
  refresh: AutoRefreshControlProps | null;
  loading: boolean;
}) {
  const router = useRouter();
  const customers = useProfileCustomers(customerIds);
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(
    { [CUSTOMERS_FILTER]: liveFilter.organizationIds, [STATES_FILTER]: liveFilter.states },
    next =>
      onFilterChange({
        organizationIds: next[CUSTOMERS_FILTER],
        states: knownValues(DiskEncryptionState, next[STATES_FILTER]),
      }),
  );
  const grid = useTableGrid('mdm-disk-encryption-devices');
  // Memoized for its identity, not for speed: the table resets on new data, and this component redraws on its own.
  const data = useMemo(
    () => (loading ? loadingPlaceholderRows<ProfileResultRow>(PAGE_SIZE) : [...rows]),
    [loading, rows],
  );
  const table = useDataTable<ProfileResultRow>({
    data,
    columns: diskEncryptionDeviceColumns(customers.options),
    // A loading row has no key yet (`loadingPlaceholderRows`).
    getRowId: (row, index) => row.key ?? `loading-${index}`,
    enableSorting: false,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  return (
    <LiveTable
      {...grid}
      table={table}
      pageSize={PAGE_SIZE}
      loadingCells={loading}
      itemName="result"
      totalCount={totalCount}
      pager={pager}
      refresh={refresh}
      isPending={isPending}
      // A row is not a link: its Customer and Incident cells are links of their own, and an anchor cannot hold one.
      onRowClick={row => router.push(routes.devices.details(row.machineId))}
    />
  );
}
