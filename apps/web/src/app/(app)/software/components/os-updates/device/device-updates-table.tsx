'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type ColumnDef,
  type Row,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  deviceUpdatesTableQuery as DeviceUpdatesTableQueryType,
  deviceUpdatesTableQuery$data,
} from '@/__generated__/deviceUpdatesTableQuery.graphql';
import { liveColumnMeta, oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { NO_ITEMS } from '@/app/components/shared/no-next-page';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { forwardPage } from '@/app/hooks/forward-page';
import { usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { OsUpdateOnDeviceStatus } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import { routes } from '@/lib/routes';
import { multiColumnFilter } from '../../shared/column-filters';
import type { SoftwareListFrameRenderProps } from '../../shared/software-list-frame';
import { type FacetOption, statusFunnel } from '../shared/facet-funnels';
import { DeviceUpdateDateCell } from './device-update-date-cell';
import { DeviceUpdateKbCell } from './device-update-kb-cell';
import { deviceUpdateName } from './device-update-name';
import { DeviceUpdateNameCell } from './device-update-name-cell';
import { DeviceUpdateStabilityCell } from './device-update-stability-cell';
import { DeviceUpdateStatusCell } from './device-update-status-cell';
import {
  DEVICE_UPDATES_COLUMNS as COLUMNS,
  DEVICE_UPDATES_PAGE_SIZE as PAGE_SIZE,
  DEVICE_UPDATES_SKELETON_ROWS,
} from './device-updates-columns';
import { type DeviceOsRefresh, useDeviceOsUpdatesRefresh } from './use-device-os-updates-refresh';

const deviceUpdatesTableQuery = graphql`
  query deviceUpdatesTableQuery(
    $machineId: String!
    $filter: DeviceOsUpdateFilterInput
    $sort: SortInput
    $first: Int
    $after: String
  ) {
    deviceOsUpdatesConnection(machineId: $machineId, filter: $filter, sort: $sort, first: $first, after: $after) {
      edges {
        node {
          identifier
          osUpdate {
            id
          }
          ...deviceUpdateName_update
          ...deviceUpdateNameCell_update
          ...deviceUpdateKbCell_update
          ...deviceUpdateStatusCell_update
          ...deviceUpdateDateCell_update
          ...deviceUpdateStabilityCell_update
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    # The funnel's options count the device's updates without the filter's statuses.
    deviceOsUpdateFilters(machineId: $machineId, filter: $filter) {
      statuses {
        value
        label
        count
      }
      filteredCount
    }
  }
`;

type UpdateRow = deviceUpdatesTableQuery$data['deviceOsUpdatesConnection']['edges'][number]['node'];

/** The update's page, for a row the device reported as pending (one installed unseen has none). */
function updateHref(row: UpdateRow): string | null {
  return row.osUpdate ? routes.software.osUpdate(row.osUpdate.id) : null;
}

function buildColumns(
  hasPolicy: boolean,
  statuses: readonly FacetOption[],
  ticked: readonly string[],
): ColumnDef<UpdateRow>[] {
  const column = (
    key: Exclude<keyof typeof COLUMNS, 'open'>,
    size: number,
    cell: (row: UpdateRow) => ReactNode,
    extra?: object,
  ) => ({
    id: COLUMNS[key].id,
    header: COLUMNS[key].header,
    cell: ({ row }: { row: Row<UpdateRow> }) => cell(row.original),
    size,
    meta: liveColumnMeta(COLUMNS[key], extra),
  });
  return [
    column('update', 360, row => <DeviceUpdateNameCell update={row} />),
    column('kb', 130, row => <DeviceUpdateKbCell update={row} />),
    column('status', 260, row => <DeviceUpdateStatusCell update={row} hasPolicy={hasPolicy} />, {
      filter: statusFunnel(statuses, ticked),
    }),
    column('date', 130, row => <DeviceUpdateDateCell update={row} />),
    column('stability', 130, row => <DeviceUpdateStabilityCell update={row} />),
    openRowColumn<UpdateRow>(COLUMNS.open, row => {
      const href = updateHref(row);
      return href ? { label: `Open ${deviceUpdateName(row)}`, href } : null;
    }),
  ];
}

const SETTINGS_KEY = 'device-os-updates';
const getRowId = (row: UpdateRow) => row.identifier;

interface DeviceUpdatesTableProps {
  machineId: string;
  hasPolicy: boolean;
  /** When the tab reads itself again: the table reads its page with it. */
  refresh: DeviceOsRefresh;
  list: SoftwareListFrameRenderProps;
}

/**
 * The device's updates (designs D1, D1b), a page at a time, filtered by status and sorted by date on the backend: the
 * latest first by default, the ones not installed last.
 */
export function DeviceUpdatesTable(props: DeviceUpdatesTableProps) {
  return (
    <StaleCursorBoundary cursor={readCursor(props.list.pageVariables)} onStaleCursor={props.list.pager.dropCursor}>
      <DeviceUpdatesLoading {...props} />
    </StaleCursorBoundary>
  );
}

function DeviceUpdatesLoading(props: DeviceUpdatesTableProps) {
  return (
    <LoadingSuspense label="Loading the device's updates">
      <DeviceUpdatesReader {...props} />
    </LoadingSuspense>
  );
}

function DeviceUpdatesReader(props: DeviceUpdatesTableProps) {
  if (useLoadingScope()) return <LoadingDeviceUpdatesTable hasPolicy={props.hasPolicy} />;
  return <DeviceUpdatesQuery {...props} />;
}

function LoadingDeviceUpdatesTable({ hasPolicy }: { hasPolicy: boolean }) {
  const tableGrid = useTableGrid(SETTINGS_KEY);
  return (
    <LiveTable
      {...tableGrid}
      columns={buildColumns(hasPolicy, NO_ITEMS, NO_ITEMS)}
      pageSize={DEVICE_UPDATES_SKELETON_ROWS}
      itemName="update"
      stickyHeader={false}
      pager={null}
    />
  );
}

function DeviceUpdatesQuery({ machineId, hasPolicy, refresh, list }: DeviceUpdatesTableProps) {
  const tableGrid = useTableGrid(SETTINGS_KEY);
  const retryKey = useRetryKey();
  const statuses = knownValues(OsUpdateOnDeviceStatus, list.deferredSelections[COLUMNS.status.id] ?? []);
  const filtered = statuses.length > 0;
  const variables = {
    machineId,
    filter: filtered ? { statuses } : null,
    sort: list.sort,
    ...forwardPage(list.pageVariables, PAGE_SIZE),
  };
  const data = useLazyLoadQuery<DeviceUpdatesTableQueryType>(deviceUpdatesTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${refresh.revision}`,
  });
  const refetch = useRefetchPage<DeviceUpdatesTableQueryType>(deviceUpdatesTableQuery, variables);
  // The tab re-reads itself while the device works, so the list draws no auto-refresh picker.
  useDeviceOsUpdatesRefresh(refetch, refresh);
  const rows = data.deviceOsUpdatesConnection.edges.map(edge => edge.node);
  const { pager } = usePagedTable({
    pager: list.pager,
    pageInfo: data.deviceOsUpdatesConnection.pageInfo,
    rowCount: rows.length,
    prefix: list.paramPrefix,
    refetch,
    autoRefresh: false,
    isPending: list.isPending,
  });
  const facets = data.deviceOsUpdateFilters;
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(list.selections, list.onSelectionsChange);
  const table = useDataTable<UpdateRow>({
    data: rows,
    columns: buildColumns(hasPolicy, facets.statuses, list.selections[COLUMNS.status.id] ?? NO_ITEMS),
    getRowId,
    enableSorting: false,
    manualPagination: true,
    state: { columnFilters },
    onColumnFiltersChange,
  });
  return (
    <LiveTable
      {...tableGrid}
      table={table}
      pageSize={PAGE_SIZE}
      itemName="update"
      totalCount={facets.filteredCount}
      stickyHeader={false}
      sort={list.sortState}
      onSortChange={list.onSortChange}
      isPending={list.isPending}
      pager={pager}
      emptyState={oneLineEmptyState(
        filtered ? 'No updates match this filter.' : 'No updates reported for this device yet.',
      )}
      rowHref={updateHref}
    />
  );
}
