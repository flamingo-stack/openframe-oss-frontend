'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  actionColumn,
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
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { profileDeviceTableQuery as ProfileDeviceTableQueryType } from '@/__generated__/profileDeviceTableQuery.graphql';
import { singleColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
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
import { formatDate } from '@/lib/format-date';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { routes } from '@/lib/routes';
import { PROFILE_STATUS_FILTER_OPTIONS } from './profile-contract';
import { ProfileDeviceRowActions } from './profile-device-row-actions';
import { ProfileIncidentCell } from './profile-incident-cell';
import type { ProfileResultRow } from './profile-result-row';
import { ProfileStatusTag } from './profile-status-tag';
import { type ProfileIncident, useProfileIncidents } from './use-profile-incidents';

const PROFILE_DEVICES_PAGE_SIZE = 20;

/** One page of the profile's devices, forward only; the cursor is in the URL. */
const profileDeviceTableQuery = graphql`
  query profileDeviceTableQuery($profileId: ID!, $statuses: [MdmProfileStatus!], $first: Int!, $after: String) {
    mdmProfileDevices(profileId: $profileId, statuses: $statuses, first: $first, after: $after) {
      edges {
        node {
          machine {
            machineId
            nickname
            hostname
            displayName
            organization {
              organizationId
              name
            }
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
    }
  }
`;

/**
 * The device table's pager keys (`devicesCursor`, …) and its refresh key. Its status filter stays `status`, the param
 * a link to a profile's failed devices carries (`routes.monitoring.profile(id, { status })`).
 */
const PAGER_PREFIX = 'devices';
const DEVICES_PAGER_PARAMS = CURSOR_PAGER_KEYS.map(key => prefixedParamName(PAGER_PREFIX, key));
const STATUS_FILTER = 'status';

const defaultResults = {
  VERIFIED: 'Applied and checked',
  VERIFYING: 'Waiting for verification',
  PENDING: 'Waiting for the device',
} satisfies Partial<Record<MdmProfileStatus, string>>;

function deviceColumns(incidents: ReadonlyMap<string, ProfileIncident>): ColumnDef<ProfileResultRow>[] {
  return [
    {
      id: 'device',
      header: 'Device',
      size: 160,
      enableHiding: false,
      cell: ({ row }) => <TruncateText>{row.original.name}</TruncateText>,
    },
    {
      id: 'customer',
      header: 'Customer',
      size: 190,
      cell: ({ row: { original } }) =>
        original.customer ? (
          <Link
            href={routes.customers.details(original.customer.id)}
            data-no-row-click
            className="min-w-0 text-ods-accent underline hover:text-ods-accent-hover"
          >
            <TruncateText>{original.customer.name}</TruncateText>
          </Link>
        ) : (
          EMPTY_VALUE
        ),
    },
    {
      id: STATUS_FILTER,
      header: 'Status',
      size: 130,
      meta: liveColumnMeta(
        { id: STATUS_FILTER, header: 'Status', width: 'w-[130px]' },
        { filter: { options: PROFILE_STATUS_FILTER_OPTIONS } },
      ),
      cell: ({ row }) => <ProfileStatusTag status={row.original.status} />,
    },
    {
      id: 'result',
      header: 'Result',
      size: 220,
      cell: ({ row }) => (
        <TruncateText>
          {row.original.detail || presentationFor(defaultResults, row.original.status) || EMPTY_VALUE}
        </TruncateText>
      ),
    },
    { id: 'since', header: 'Since', size: 110, cell: ({ row }) => formatDate(row.original.updatedAt) },
    {
      id: 'incident',
      header: 'Incident',
      size: 110,
      cell: ({ row }) => <ProfileIncidentCell incidentId={row.original.incidentId} incidents={incidents} />,
    },
    actionColumn<ProfileResultRow>({
      id: 'actions',
      cell: ({ row }) => (
        <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
          <ProfileDeviceRowActions row={row.original} />
        </div>
      ),
    }),
  ];
}

interface DevicesPageProps {
  profileId: string;
  statuses: readonly MdmProfileStatus[];
  /** The URL's statuses, live: the funnel shows them at once, while the page on screen is still the deferred one's. */
  liveStatuses: readonly MdmProfileStatus[];
  onStatusesChange: (next: string[]) => void;
  pager: UseCursorPagerReturn;
  pageVariables: CursorPagerVariables;
  isPending: boolean;
}

/** The profile page's devices, one page at a time, filtered by their status with the profile. */
export function ProfileDeviceTable({ profileId }: { profileId: string }) {
  const { params, setParams } = useApiParams(
    { [STATUS_FILTER]: { type: 'array', default: [] } },
    { resetKeys: DEVICES_PAGER_PARAMS, resetHistory: 'push' },
  );
  const selected = params[STATUS_FILTER];
  // Memoized for its identity, not for speed: `useDeferredQuery` tells a pending refetch by comparing references.
  const statuses = useMemo(() => knownValues(MdmProfileStatus, selected), [selected]);
  const pager = useCursorPager({
    prefix: PAGER_PREFIX,
    pageSize: PROFILE_DEVICES_PAGE_SIZE,
    ...PAGED_LISTS.mdmProfileDevices,
    resetOn: statuses.join(),
  });
  const { deferredFilters, deferredPage, isPending } = useDeferredQuery(statuses, '', pager.variables);

  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)]">
      <h2 className="text-h5">Devices</h2>
      <ContentErrorBoundary message="Couldn't load device results." resetKey={`${profileId}:${deferredFilters.join()}`}>
        <StaleCursorBoundary cursor={readCursor(deferredPage)} onStaleCursor={pager.dropCursor}>
          <ProfileDevicesLoading
            profileId={profileId}
            statuses={deferredFilters}
            liveStatuses={statuses}
            onStatusesChange={next => setParams({ [STATUS_FILTER]: next })}
            pager={pager}
            pageVariables={deferredPage}
            isPending={isPending}
          />
        </StaleCursorBoundary>
      </ContentErrorBoundary>
    </section>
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
    return (
      <ProfileDevicesRows
        liveStatuses={props.liveStatuses}
        onStatusesChange={props.onStatusesChange}
        rows={NO_ITEMS}
        {...controls}
        isPending={false}
        loading
      />
    );
  return <ProfileDevicesQueryReader {...props} />;
}

function ProfileDevicesQueryReader(props: DevicesPageProps) {
  const { profileId, statuses, pager, pageVariables, isPending } = props;
  const retryKey = useRetryKey();
  // A retry here or on the device's page, or Mingo's change to the profile: the page is read again.
  const changed = useListRefreshEpoch('mdmProfiles');
  const variables = {
    profileId,
    statuses: statuses.length ? [...statuses] : null,
    ...forwardPage(pageVariables, PROFILE_DEVICES_PAGE_SIZE),
  };
  const data = useLazyLoadQuery<ProfileDeviceTableQueryType>(profileDeviceTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<ProfileDeviceTableQueryType>(profileDeviceTableQuery, variables);
  const { edges, pageInfo } = data.mdmProfileDevices;
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, prefix: PAGER_PREFIX, refetch, isPending });
  const rows = edges.map(({ node: { machine, ...result } }): ProfileResultRow => ({
    key: machine.machineId,
    profileId,
    machineId: machine.machineId,
    name:
      getDeviceName({ nickname: machine.nickname, hostname: machine.hostname, displayName: machine.displayName }) ||
      machine.machineId,
    customer: machine.organization
      ? { id: machine.organization.organizationId, name: machine.organization.name }
      : null,
    status: result.status,
    detail: result.detail ?? null,
    updatedAt: result.updatedAt ?? null,
    incidentId: result.incidentId ?? null,
  }));
  return (
    <ProfileDevicesRows
      liveStatuses={props.liveStatuses}
      onStatusesChange={props.onStatusesChange}
      rows={rows}
      {...paged}
      isPending={isPending}
      loading={false}
    />
  );
}

function ProfileDevicesRows({
  liveStatuses,
  onStatusesChange,
  rows,
  pager,
  refresh,
  isPending,
  loading,
}: Pick<DevicesPageProps, 'liveStatuses' | 'onStatusesChange' | 'isPending'> & {
  rows: readonly ProfileResultRow[];
  pager: CursorPagerFooterProps | null;
  refresh: AutoRefreshControlProps | null;
  loading: boolean;
}) {
  const router = useRouter();
  const incidents = useProfileIncidents(rows.filter(row => row.incidentId).map(row => row.machineId));
  const { columnFilters, onColumnFiltersChange } = singleColumnFilter(STATUS_FILTER, liveStatuses, onStatusesChange);
  const grid = useTableGrid('mdm-profile-devices');
  // Memoized for its identity, not for speed: the table resets on new data, and this component redraws on its own.
  const data = useMemo(
    () => (loading ? loadingPlaceholderRows<ProfileResultRow>(PROFILE_DEVICES_PAGE_SIZE) : [...rows]),
    [loading, rows],
  );
  const table = useDataTable<ProfileResultRow>({
    data,
    columns: deviceColumns(incidents),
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
      pager={pager}
      refresh={refresh}
      isPending={isPending}
      // A row is not a link: its Customer and Incident cells are links of their own, and an anchor cannot hold one.
      onRowClick={row => router.push(routes.devices.details(row.machineId))}
    />
  );
}
