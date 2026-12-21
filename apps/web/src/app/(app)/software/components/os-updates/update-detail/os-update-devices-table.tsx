'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type ColumnDef,
  type DataTableFilterOption,
  LoadingWhen,
  type Row,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  osUpdateDevicesTableQuery as OsUpdateDevicesTableQueryType,
  osUpdateDevicesTableQuery$data,
} from '@/__generated__/osUpdateDevicesTableQuery.graphql';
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
import { deviceStatusTag } from '../shared/os-update-presentation';
import { type CustomerFunnel, useCustomerFunnel } from '../shared/use-customer-funnel';
import { OsUpdateDeviceCustomerCell } from './os-update-device-customer-cell';
import { type OsUpdateDeviceDate, OsUpdateDeviceDatesCell } from './os-update-device-dates-cell';
import { OsUpdateDeviceNameCell } from './os-update-device-name-cell';
import { type OsUpdateDeviceRow, osUpdateDeviceHref } from './os-update-device-row';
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
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    total: osUpdateDeviceFilters(osUpdateId: $osUpdateId, filter: $filter) {
      filteredCount
      notManageableDeviceCount
    }
    options: osUpdateDeviceFilters(osUpdateId: $osUpdateId) {
      statuses {
        value
        count
      }
    }
  }
`;

type StatusFacet = osUpdateDevicesTableQuery$data['options']['statuses'];

/** The Status funnel: the statuses the update's devices have, worded as the tags are. */
function statusFilterOptions(statuses: StatusFacet): DataTableFilterOption[] {
  return statuses.flatMap(option =>
    option.count > 0
      ? [{ id: option.value, value: option.value, label: deviceStatusTag(option.value).label, count: option.count }]
      : [],
  );
}

function dateColumn(column: (typeof COLUMNS)['pendingSince' | 'installedAt' | 'lastScan'], date: OsUpdateDeviceDate) {
  return {
    id: column.id,
    header: column.header,
    cell: ({ row }: { row: Row<OsUpdateDeviceRow> }) => <OsUpdateDeviceDatesCell device={row.original} date={date} />,
    size: 150,
    meta: liveColumnMeta(column),
  };
}

/** The columns of an update's devices: the Customer funnel offers the tenant's customers, Status its devices' statuses. */
function osUpdateDeviceColumns(
  statusOptions: DataTableFilterOption[],
  customers: CustomerFunnel,
): ColumnDef<OsUpdateDeviceRow>[] {
  return [
    {
      id: COLUMNS.device.id,
      header: COLUMNS.device.header,
      cell: ({ row }: { row: Row<OsUpdateDeviceRow> }) => <OsUpdateDeviceNameCell device={row.original} />,
      size: 240,
      meta: liveColumnMeta(COLUMNS.device),
    },
    {
      id: COLUMNS.customer.id,
      header: COLUMNS.customer.header,
      cell: ({ row }: { row: Row<OsUpdateDeviceRow> }) => <OsUpdateDeviceCustomerCell device={row.original} />,
      size: 200,
      meta: liveColumnMeta(COLUMNS.customer, { filter: customers }),
    },
    {
      id: COLUMNS.status.id,
      header: COLUMNS.status.header,
      cell: ({ row }: { row: Row<OsUpdateDeviceRow> }) => <OsUpdateDeviceStatusCell device={row.original} />,
      size: 260,
      meta: liveColumnMeta(COLUMNS.status, { filter: { options: statusOptions } }),
    },
    dateColumn(COLUMNS.pendingSince, 'pendingSince'),
    dateColumn(COLUMNS.installedAt, 'installedAt'),
    dateColumn(COLUMNS.lastScan, 'lastScanAt'),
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

/** What the boundaries below hand on: the Customer funnel, kept above them so its customers outlive a refetch. */
interface OsUpdateDevicesInnerProps extends OsUpdateDevicesTableProps {
  customers: CustomerFunnel;
}

/** An update's devices, a page at a time with its cursor in the URL, under the stale-cursor and loading boundaries. */
export function OsUpdateDevicesTable(props: OsUpdateDevicesTableProps) {
  const customers = useCustomerFunnel();
  return (
    <StaleCursorBoundary cursor={readCursor(props.list.pageVariables)} onStaleCursor={props.list.pager.dropCursor}>
      <OsUpdateDevicesLoading {...props} customers={customers} />
    </StaleCursorBoundary>
  );
}

function OsUpdateDevicesLoading(props: OsUpdateDevicesInnerProps) {
  return (
    <LoadingSuspense label="Loading the update's devices">
      <OsUpdateDevicesReader {...props} />
    </LoadingSuspense>
  );
}

function OsUpdateDevicesReader(props: OsUpdateDevicesInnerProps) {
  if (useLoadingScope()) return <LoadingOsUpdateDevicesTable list={props.list} customers={props.customers} />;
  return <OsUpdateDevicesQuery {...props} />;
}

/** The devices' loading form: under the read's own scope, and while the page holds its sections for one reveal. */
function LoadingOsUpdateDevicesTable({ list, customers }: Pick<OsUpdateDevicesInnerProps, 'list' | 'customers'>) {
  const tableGrid = useTableGrid(OS_UPDATE_DEVICES_SETTINGS_KEY);
  const controls = useLoadingPagedTable(list.paramPrefix);
  return (
    <LiveTable
      {...tableGrid}
      columns={osUpdateDeviceColumns([], customers)}
      pageSize={PAGE_SIZE}
      stickyHeaderOffset={list.stickyHeaderOffset}
      itemName="device"
      {...controls}
    />
  );
}

function OsUpdateDevicesQuery({ osUpdateId, list, customers }: OsUpdateDevicesInnerProps) {
  const retryKey = useRetryKey();
  const statuses = knownValues(OsUpdateOnDeviceStatus, list.deferredSelections.statuses ?? []);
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
        <LoadingOsUpdateDevicesTable list={list} customers={customers} />
      </LoadingWhen>
    );
  }

  return (
    <OsUpdateDevicesRows
      rows={rows}
      list={list}
      filtered={filtered}
      totalCount={data.total.filteredCount}
      notManageableCount={data.total.notManageableDeviceCount}
      columns={osUpdateDeviceColumns(statusFilterOptions(data.options.statuses), customers)}
      paged={paged}
    />
  );
}
