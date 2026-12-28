'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type AutoRefreshControlProps,
  type ColumnDef,
  TruncateText,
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
import type { profileDeviceTableQuery as ProfileDeviceTableQueryType } from '@/__generated__/profileDeviceTableQuery.graphql';
import { multiColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import type { AvatarOption } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { ContentErrorBoundary, NO_ITEMS, useRetryKey } from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { forwardPage } from '@/app/hooks/forward-page';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { MdmProfileStatus } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { knownValues, presentationFor } from '@/lib/exhaustive-map';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { routes } from '@/lib/routes';
import { PROFILE_STATUS_FILTER_OPTIONS } from './profile-contract';
import { CUSTOMERS_FILTER, STATUS_FILTER } from './profile-list-columns';
import { profileResultColumns } from './profile-result-columns';
import { type ProfileResultRow, readProfileResultMachine } from './profile-result-row';
import { ProfileStatusTag } from './profile-status-tag';
import { useProfileCustomers } from './use-profile-customers';
import { type ProfileIncident, useProfileIncidents } from './use-profile-incidents';

const PROFILE_DEVICES_PAGE_SIZE = 20;

/** One page of the profile's devices, forward only; the cursor is in the URL. */
const profileDeviceTableQuery = graphql`
  query profileDeviceTableQuery(
    $id: ID!
    $organizationIds: [String!]
    $statuses: [MdmProfileStatus!]
    $first: Int!
    $after: String
  ) {
    mdmProfileDevices(
      profileId: $id
      organizationIds: $organizationIds
      statuses: $statuses
      first: $first
      after: $after
    ) {
      edges {
        node {
          machine {
            ...profileResultRow_machine
          }
          status
          detail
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

/**
 * The device table's pager keys (`devicesCursor`, …) and its refresh key. Its filters stay `customers` and `status`:
 * `status` is the param a link to a profile's failed devices carries (`routes.monitoring.profile(id, { status })`).
 */
const PAGER_PREFIX = 'devices';
const DEVICES_PAGER_PARAMS = CURSOR_PAGER_KEYS.map(key => prefixedParamName(PAGER_PREFIX, key));
// Not the param's name (`customers`): a viewer's saved column layout knows the column by this id.
const CUSTOMER_COLUMN = 'customer';

const defaultResults = {
  VERIFIED: 'Applied and checked',
  VERIFYING: 'Waiting for verification',
  PENDING: 'Waiting for the device',
} satisfies Partial<Record<MdmProfileStatus, string>>;

function deviceColumns(
  customers: readonly AvatarOption[],
  incidents: ReadonlyMap<string, ProfileIncident>,
): ColumnDef<ProfileResultRow>[] {
  return profileResultColumns({
    customer: {
      id: CUSTOMER_COLUMN,
      filterOptions: customers.map(({ value, label }) => ({ id: value, label, value })),
      accent: true,
    },
    status: {
      id: STATUS_FILTER,
      header: 'Status',
      size: 130,
      meta: liveColumnMeta(
        { id: STATUS_FILTER, header: 'Status', width: 'w-[130px]' },
        { filter: { options: PROFILE_STATUS_FILTER_OPTIONS } },
      ),
      cell: ({ row }) => <ProfileStatusTag status={row.original.status} />,
    },
    reason: {
      id: 'result',
      header: 'Result',
      size: 220,
      cell: ({ row }) => (
        <TruncateText>
          {row.original.detail || presentationFor(defaultResults, row.original.status) || EMPTY_VALUE}
        </TruncateText>
      ),
    },
    incidents,
  });
}

interface DevicesFilter {
  organizationIds: readonly string[];
  statuses: readonly MdmProfileStatus[];
}

interface DevicesPageProps {
  profileId: string;
  /** The profile's customers: the Customer filter's options. */
  customerIds: readonly string[];
  filter: DevicesFilter;
  /** The URL's filter, live: the funnels show it at once, while the page on screen is still the deferred one's. */
  liveFilter: DevicesFilter;
  onFilterChange: (next: DevicesFilter) => void;
  pager: UseCursorPagerReturn;
  pageVariables: CursorPagerVariables;
  isPending: boolean;
}

/** The profile page's devices, one page at a time, filtered by their customer and their status with the profile. */
export function ProfileDeviceTable({ profileId, customerIds }: { profileId: string; customerIds: readonly string[] }) {
  const { params, setParams } = useApiParams(
    {
      [CUSTOMERS_FILTER]: { type: 'array', default: [] },
      [STATUS_FILTER]: { type: 'array', default: [] },
    },
    { resetKeys: DEVICES_PAGER_PARAMS, resetHistory: 'push' },
  );
  const customers = params[CUSTOMERS_FILTER];
  const statuses = params[STATUS_FILTER];
  // Memoized for its identity, not for speed: `useDeferredQuery` tells a pending refetch by comparing references.
  const filter = useMemo<DevicesFilter>(
    () => ({ organizationIds: customers, statuses: knownValues(MdmProfileStatus, statuses) }),
    [customers, statuses],
  );
  const pager = useCursorPager({
    prefix: PAGER_PREFIX,
    pageSize: PROFILE_DEVICES_PAGE_SIZE,
    ...PAGED_LISTS.mdmProfileDevices,
    resetOn: JSON.stringify(filter),
  });
  const { deferredFilters, deferredPage, isPending } = useDeferredQuery(filter, '', pager.variables);

  return (
    <ContentErrorBoundary
      message="Couldn't load device results."
      resetKey={`${profileId}:${JSON.stringify(deferredFilters)}`}
    >
      <StaleCursorBoundary cursor={readCursor(deferredPage)} onStaleCursor={pager.dropCursor}>
        <ProfileDevicesLoading
          profileId={profileId}
          customerIds={customerIds}
          filter={deferredFilters}
          liveFilter={filter}
          onFilterChange={next =>
            setParams({ [CUSTOMERS_FILTER]: [...next.organizationIds], [STATUS_FILTER]: [...next.statuses] })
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
function ProfileDevicesLoading(props: DevicesPageProps) {
  return (
    <LoadingSuspense label="Loading device results">
      <ProfileDevicesReader {...props} />
    </LoadingSuspense>
  );
}

function ProfileDevicesReader(props: DevicesPageProps) {
  const controls = useLoadingPagedTable(PAGER_PREFIX);
  if (useLoadingScope())
    return <ProfileDevicesRows {...props} rows={NO_ITEMS} totalCount={0} {...controls} isPending={false} loading />;
  return <ProfileDevicesQueryReader {...props} />;
}

function ProfileDevicesQueryReader(props: DevicesPageProps) {
  const { profileId, filter, pager, pageVariables, isPending } = props;
  const retryKey = useRetryKey();
  // A retry here or on the device's page, or Mingo's change to the profile: the page is read again.
  const changed = useListRefreshEpoch('mdmProfiles');
  const variables = {
    id: profileId,
    organizationIds: filter.organizationIds.length ? [...filter.organizationIds] : null,
    statuses: filter.statuses.length ? [...filter.statuses] : null,
    ...forwardPage(pageVariables, PROFILE_DEVICES_PAGE_SIZE),
  };
  const data = useLazyLoadQuery<ProfileDeviceTableQueryType>(profileDeviceTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<ProfileDeviceTableQueryType>(profileDeviceTableQuery, variables);
  const { edges, pageInfo, filteredCount } = data.mdmProfileDevices;
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, prefix: PAGER_PREFIX, refetch, isPending });
  const rows = edges.map(({ node: { machine, ...result } }): ProfileResultRow => ({
    ...readProfileResultMachine(machine),
    profileId,
    status: result.status,
    detail: result.detail ?? null,
    updatedAt: result.updatedAt ?? null,
    incidentId: result.incidentId ?? null,
  }));
  return (
    <ProfileDevicesRows
      {...props}
      rows={rows}
      totalCount={filteredCount}
      {...paged}
      isPending={isPending}
      loading={false}
    />
  );
}

function ProfileDevicesRows({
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
  const incidents = useProfileIncidents(rows.filter(row => row.incidentId).map(row => row.machineId));
  const customers = useProfileCustomers(customerIds);
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(
    { [CUSTOMER_COLUMN]: liveFilter.organizationIds, [STATUS_FILTER]: liveFilter.statuses },
    next =>
      onFilterChange({
        organizationIds: next[CUSTOMER_COLUMN],
        statuses: knownValues(MdmProfileStatus, next[STATUS_FILTER]),
      }),
  );
  const grid = useTableGrid('mdm-profile-devices');
  // Memoized for its identity, not for speed: the table resets on new data, and this component redraws on its own.
  const data = useMemo(
    () => (loading ? loadingPlaceholderRows<ProfileResultRow>(PROFILE_DEVICES_PAGE_SIZE) : [...rows]),
    [loading, rows],
  );
  const table = useDataTable<ProfileResultRow>({
    data,
    columns: deviceColumns(customers.options, incidents),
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
      pageSize={PROFILE_DEVICES_PAGE_SIZE}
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
