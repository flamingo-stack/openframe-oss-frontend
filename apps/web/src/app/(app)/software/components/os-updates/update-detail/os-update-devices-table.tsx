'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type ColumnDef,
  LoadingWhen,
  type Row,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { osUpdateDevicesTableQuery as OsUpdateDevicesTableQueryType } from '@/__generated__/osUpdateDevicesTableQuery.graphql';
import { liveColumnMeta, useRetryKey } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { useRevealHeld, useRevealPart } from '@/app/components/shared/reveal-together';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { forwardPage } from '@/app/hooks/forward-page';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { OsUpdateOnDeviceStatus } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import type { SoftwareListFrameRenderProps } from '../../shared/software-list-frame';
import { customerFunnel, type FacetOption, statusFunnel } from '../shared/facet-funnels';
import { OsUpdateDeviceCustomerCell } from './os-update-device-customer-cell';
import { type OsUpdateDeviceDate, OsUpdateDeviceDatesCell } from './os-update-device-dates-cell';
import { OsUpdateDeviceLastScanCell } from './os-update-device-last-scan-cell';
import { OsUpdateDeviceNameCell } from './os-update-device-name-cell';
import { type OsUpdateDeviceRow, osUpdateDeviceHref } from './os-update-device-row';
import { OsUpdateDeviceStabilityCell } from './os-update-device-stability-cell';
import { OsUpdateDeviceStatusCell } from './os-update-device-status-cell';
import {
  OS_UPDATE_DEVICE_COLUMNS as COLUMNS,
  OS_UPDATE_DEVICES_PAGE_SIZE as PAGE_SIZE,
  OS_UPDATE_DEVICES_SETTINGS_KEY,
} from './os-update-devices-columns';
import { OsUpdateDevicesRows } from './os-update-devices-rows';
import { OS_UPDATE_REVEAL } from './os-update-reveal';

const osUpdateDevicesTableQuery = graphql`
  query osUpdateDevicesTableQuery(
    $osUpdateId: ID!
    $filter: OsUpdateDeviceFilterInput
    $sort: SortInput
    $first: Int
    $after: String
  ) {
    osUpdateDevices(osUpdateId: $osUpdateId, filter: $filter, sort: $sort, first: $first, after: $after) {
      edges {
        node {
          # The row's id and its link to the device's OS tab (none for a device that is gone).
          machineId
          machine {
            id
          }
          ...osUpdateDeviceNameCell_device
          ...osUpdateDeviceCustomerCell_device
          ...osUpdateDeviceStatusCell_device
          ...osUpdateDeviceDatesCell_device
          ...osUpdateDeviceStabilityCell_device
          ...osUpdateDeviceLastScanCell_device
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    # Skipped: the devices without the update read Skipped, and follow Skip / Allow (the update's own record).
    osUpdate(id: $osUpdateId) {
      skippedAt
    }
    # The funnels' options: each field's count the devices of the filter without that field.
    osUpdateDeviceFilters(osUpdateId: $osUpdateId, filter: $filter) {
      statuses {
        value
        label
        count
      }
      organizationIds {
        value
        label
        count
      }
      filteredCount
      notManageableDeviceCount
    }
  }
`;

function dateColumn(column: (typeof COLUMNS)['pendingSince' | 'installedAt'], date: OsUpdateDeviceDate) {
  return {
    id: column.id,
    header: column.header,
    cell: ({ row }: { row: Row<OsUpdateDeviceRow> }) => <OsUpdateDeviceDatesCell device={row.original} date={date} />,
    size: 148,
    meta: liveColumnMeta(column),
  };
}

/** The two funnels' facets, as the backend counts them. */
interface DeviceFacets {
  statuses: readonly FacetOption[];
  organizationIds: readonly FacetOption[];
}

const NO_FACETS: DeviceFacets = { statuses: [], organizationIds: [] };

/** The columns of an update's devices, their funnels offering what the backend counted. */
function osUpdateDeviceColumns(
  facets: DeviceFacets,
  selections: SoftwareListFrameRenderProps['selections'],
  skipped: boolean,
): ColumnDef<OsUpdateDeviceRow>[] {
  return [
    {
      id: COLUMNS.device.id,
      header: COLUMNS.device.header,
      cell: ({ row }: { row: Row<OsUpdateDeviceRow> }) => <OsUpdateDeviceNameCell device={row.original} />,
      size: 190,
      meta: liveColumnMeta(COLUMNS.device),
    },
    {
      id: COLUMNS.customer.id,
      header: COLUMNS.customer.header,
      cell: ({ row }: { row: Row<OsUpdateDeviceRow> }) => <OsUpdateDeviceCustomerCell device={row.original} />,
      size: 170,
      meta: liveColumnMeta(COLUMNS.customer, { filter: customerFunnel(facets.organizationIds) }),
    },
    {
      id: COLUMNS.status.id,
      header: COLUMNS.status.header,
      cell: ({ row }: { row: Row<OsUpdateDeviceRow> }) => (
        <OsUpdateDeviceStatusCell device={row.original} skipped={skipped} />
      ),
      size: 220,
      meta: liveColumnMeta(COLUMNS.status, {
        filter: statusFunnel(facets.statuses, selections[COLUMNS.status.id] ?? [], skipped),
      }),
    },
    dateColumn(COLUMNS.pendingSince, 'pendingSince'),
    dateColumn(COLUMNS.installedAt, 'installedAt'),
    {
      id: COLUMNS.stability.id,
      header: COLUMNS.stability.header,
      cell: ({ row }: { row: Row<OsUpdateDeviceRow> }) => <OsUpdateDeviceStabilityCell device={row.original} />,
      size: 125,
      meta: liveColumnMeta(COLUMNS.stability),
    },
    {
      id: COLUMNS.lastScan.id,
      header: COLUMNS.lastScan.header,
      cell: ({ row }: { row: Row<OsUpdateDeviceRow> }) => <OsUpdateDeviceLastScanCell device={row.original} />,
      size: 130,
      meta: liveColumnMeta(COLUMNS.lastScan),
    },
    openRowColumn<OsUpdateDeviceRow>(COLUMNS.open, row => ({
      label: 'Open device in new tab',
      href: osUpdateDeviceHref(row),
    })),
  ];
}

interface OsUpdateDevicesTableProps {
  osUpdateId: string;
  list: SoftwareListFrameRenderProps;
}

/** An update's devices, a page at a time with its cursor in the URL, under the stale-cursor and loading boundaries. */
export function OsUpdateDevicesTable(props: OsUpdateDevicesTableProps) {
  return (
    <StaleCursorBoundary cursor={readCursor(props.list.pageVariables)} onStaleCursor={props.list.pager.dropCursor}>
      <OsUpdateDevicesLoading {...props} />
    </StaleCursorBoundary>
  );
}

function OsUpdateDevicesLoading(props: OsUpdateDevicesTableProps) {
  return (
    <LoadingSuspense label="Loading the update's devices">
      <OsUpdateDevicesReader {...props} />
    </LoadingSuspense>
  );
}

function OsUpdateDevicesReader(props: OsUpdateDevicesTableProps) {
  if (useLoadingScope()) return <LoadingOsUpdateDevicesTable list={props.list} />;
  return <OsUpdateDevicesQuery {...props} />;
}

/** The devices' loading form: under the read's own scope, and while the page holds its sections for one reveal. */
function LoadingOsUpdateDevicesTable({ list }: Pick<OsUpdateDevicesTableProps, 'list'>) {
  const tableGrid = useTableGrid(OS_UPDATE_DEVICES_SETTINGS_KEY);
  const controls = useLoadingPagedTable(list.paramPrefix);
  return (
    <LiveTable
      {...tableGrid}
      columns={osUpdateDeviceColumns(NO_FACETS, list.selections, false)}
      pageSize={PAGE_SIZE}
      stickyHeaderOffset={list.stickyHeaderOffset}
      itemName="device"
      {...controls}
    />
  );
}

function OsUpdateDevicesQuery({ osUpdateId, list }: OsUpdateDevicesTableProps) {
  const retryKey = useRetryKey();
  const statuses = knownValues(OsUpdateOnDeviceStatus, list.deferredSelections[COLUMNS.status.id] ?? []);
  const organizationIds = list.deferredSelections[COLUMNS.customer.id] ?? [];
  const filtered = statuses.length > 0 || organizationIds.length > 0;
  const variables = {
    osUpdateId,
    filter: filtered
      ? { ...(statuses.length > 0 && { statuses }), ...(organizationIds.length > 0 && { organizationIds }) }
      : null,
    sort: list.sort,
    ...forwardPage(list.pageVariables, PAGE_SIZE),
  };
  const data = useLazyLoadQuery<OsUpdateDevicesTableQueryType>(osUpdateDevicesTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: retryKey,
  });
  const refetch = useRefetchPage<OsUpdateDevicesTableQueryType>(osUpdateDevicesTableQuery, variables);
  const rows = data.osUpdateDevices.edges.map(edge => edge.node);
  const facets = data.osUpdateDeviceFilters;
  const paged = usePagedTable({
    pager: list.pager,
    pageInfo: data.osUpdateDevices.pageInfo,
    rowCount: rows.length,
    prefix: list.paramPrefix,
    refetch,
    isPending: list.isPending,
  });
  useRevealPart(OS_UPDATE_REVEAL.devices, true);
  // Held until the update above has answered too: its notice would push a table already on screen down. In a loading
  // scope: the placeholder rows carry no fragment, so a cell reads none.
  if (useRevealHeld()) {
    return (
      <LoadingWhen loading>
        <LoadingOsUpdateDevicesTable list={list} />
      </LoadingWhen>
    );
  }

  return (
    <OsUpdateDevicesRows
      rows={rows}
      list={list}
      filtered={filtered}
      totalCount={facets.filteredCount}
      notManageableCount={facets.notManageableDeviceCount}
      columns={osUpdateDeviceColumns(facets, list.selections, Boolean(data.osUpdate?.skippedAt))}
      paged={paged}
    />
  );
}
